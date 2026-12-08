-- Cenários do programa de crédito (teto mensal, cenários de regra). Transação desfeita: só LOCAL.
-- Rodar: docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f - < este arquivo
-- (precisa de superusuário, como credit_triggers_scenarios.sql: a fixture escreve em tabelas sem acesso do app).
begin;

-- Fixture: orçamento de sobra e uma pessoa existente.
insert into public.reward_budget_entries (period, kind, amount_cents, ref, note)
values (to_char(now() at time zone 'America/Porto_Velho', 'YYYY-MM'), 'credit', 100000000, 'test-budget', 'fixture de teste');

do $$
declare
  p uuid := (select id from public.profiles order by id limit 1);
  g jsonb;
  total_granted int := 0;
  i int;
begin
  -- Teto padrão R$ 300 (30000). Cada pedido de R$ 50 (5000): dá 6 concessões cheias e a 7ª sai parcial/vazia.
  update public.credit_settings set monthly_cap_cents = 30000, daily_cap_cents = 100000 where id = 1;
  insert into public.credit_earning_rules (code, label, amount_cents, once_per_profile, sort_order)
    values ('teste_teto', 'teste', 5000, false, 999) on conflict (code) do update set amount_cents = 5000, is_active = true;

  for i in 1..7 loop
    g := public.grant_promo_earning(p, 'teste_teto', 'ref-' || i);
    raise notice 'concessao %: % (%)', i, g->>'reason', g->>'amount_cents';
  end loop;
  if (select coalesce(sum(amount_cents),0) from public.promo_credit_ledger
        where profile_id = p and ref like 'earn:teste_teto:%') <> 30000 then
    raise exception 'FALHOU: teto de R$ 300 no mês não foi respeitado';
  end if;
  raise notice 'OK: teto mensal de R$ 300 respeitado';

  -- Depois de estourar, a próxima sai como monthly_cap e não grava nada.
  g := public.grant_promo_earning(p, 'teste_teto', 'ref-extra');
  if g->>'reason' <> 'monthly_cap' then raise exception 'FALHOU: deveria recusar por monthly_cap, veio %', g; end if;
  raise notice 'OK: após o teto, recusa com monthly_cap';

  -- Duplicidade: mesma referência não paga de novo.
  g := public.grant_promo_earning(p, 'teste_teto', 'ref-1');
  if g->>'reason' <> 'duplicate' then raise exception 'FALHOU: duplicidade não barrada %', g; end if;
  raise notice 'OK: referência repetida não paga';

  -- Teto alterado pelo admin vale na hora (teto maior libera mais).
  update public.credit_settings set monthly_cap_cents = 40000 where id = 1;
  g := public.grant_promo_earning(p, 'teste_teto', 'ref-depois-do-teto');
  if g->>'reason' <> 'granted' or (g->>'amount_cents')::int <> 5000 then
    raise exception 'FALHOU: com teto maior o ganho deveria voltar cheio, veio %', g;
  end if;
  raise notice 'OK: aumentar o teto libera o crédito na hora';

  -- Caso parcial: já ganhou 35000; com teto 41000 sobram 6000, então uma regra de 5000 cabe e a seguinte sai parcial de 1000.
  update public.credit_settings set monthly_cap_cents = 41000 where id = 1;
  g := public.grant_promo_earning(p, 'teste_teto', 'ref-parcial-1');
  if g->>'reason' <> 'granted' or (g->>'amount_cents')::int <> 5000 then
    raise exception 'FALHOU: deveria caber cheio, veio %', g;
  end if;
  g := public.grant_promo_earning(p, 'teste_teto', 'ref-parcial-2');
  if g->>'reason' <> 'partial_cap' or (g->>'amount_cents')::int <> 1000 then
    raise exception 'FALHOU: deveria sair parcial de 1000, veio %', g;
  end if;
  raise notice 'OK: sai parcial quando falta pouco para o teto';

  -- Regras novas existem e estão ativas; as duas parcelas antigas estão desligadas.
  if (select count(*) from public.credit_earning_rules where code in
        ('cliente_trazido','pessoa_indicada','motorista_indicado','servico_indicado','loja_indicada',
         'loja_primeira_venda','marco_vendas_10','marco_vendas_50','marco_vendas_100') and is_active) <> 9 then
    raise exception 'FALHOU: faltam regras novas ativas';
  end if;
  if exists (select 1 from public.credit_earning_rules where code like 'cliente_novo_%' and is_active) then
    raise exception 'FALHOU: parcelas antigas de cliente novo ainda ativas';
  end if;
  raise notice 'OK: 9 regras novas ativas e parcelas antigas desligadas';

  -- Job roda sem erro com o banco de teste.
  perform public.credit_earnings_tick();
  raise notice 'OK: credit_earnings_tick roda sem erro';
end $$;

rollback;
