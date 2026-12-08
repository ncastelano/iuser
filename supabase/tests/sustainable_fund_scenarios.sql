-- Cenários do programa de crédito sustentável (20261130000232). Transação desfeita: só LOCAL.
-- Rodar: docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 -f supabase/tests/sustainable_fund_scenarios.sql
begin;
update public.credit_settings set missions_min_paid_plans = 0, asaas_balance_cents = 1000000000000, asaas_balance_at = now() where id = 1;
do $$
declare
  a uuid := (select id from public.profiles order by id limit 1);
  b uuid := (select id from public.profiles where id <> (select id from public.profiles order by id limit 1) order by id limit 1);
  g jsonb;
  f jsonb;
  bud_before bigint;
  per text := to_char(now() at time zone 'America/Porto_Velho', 'YYYY-MM');
begin
  update public.credit_settings set monthly_cap_cents = 200, daily_cap_cents = 100000, fund_percent_bp = 2000 where id = 1;
  -- orçamento de teste grande o bastante
  insert into public.reward_budget_entries (period, kind, amount_cents, ref, note)
    values (per, 'credit', 100000000, 'test-sustainable-budget', 'fixture');

  -- 1) TETO MENSAL só nas recorrentes: cliente_trazido (R$ 2) uma vez; a 2ª no mês é recusada
  g := public.grant_promo_earning(a, 'cliente_trazido', 'cs-1');
  if g->>'granted' <> 'true' or (g->>'amount_cents')::int <> 200 then raise exception 'FALHOU 1 (1ª recorrente deveria pagar R$ 2): %', g; end if;
  g := public.grant_promo_earning(a, 'cliente_trazido', 'cs-2');
  if g->>'reason' <> 'monthly_cap' then raise exception 'FALHOU 2 (teto mensal de R$ 2 nas recorrentes): %', g; end if;
  raise notice 'OK: teto mensal de R$ 2 corta a 2ª missão repetível do mês';

  -- 2) Saldo direto (não recorrente) NÃO entra no teto mensal: 3 de R$ 10 no mesmo mês passam
  insert into public.credit_earning_rules (code, label, amount_cents, once_per_profile, sort_order, recurring, is_active)
    values ('cs_saldo_teste', 'saldo direto teste', 1000, false, 991, false, true)
    on conflict (code) do update set amount_cents = 1000, recurring = false, is_active = true, once_per_profile = false,
      daily_limit = null, monthly_limit = null;
  g := public.grant_promo_earning(a, 'cs_saldo_teste', 's1');
  g := public.grant_promo_earning(a, 'cs_saldo_teste', 's2');
  g := public.grant_promo_earning(a, 'cs_saldo_teste', 's3');
  if g->>'granted' <> 'true' then raise exception 'FALHOU 3 (saldo direto não deveria cair no teto de R$ 2): %', g; end if;
  raise notice 'OK: saldo direto (cadastro/marco) não entra no teto mensal de R$ 2';

  -- 3) Fundo: pagamento SEM indicador de R$ 100 → fundo de 20% de R$ 100 = R$ 20 (2000 centavos)
  select count(*) into bud_before from public.reward_budget_entries where ref like 'fund:cs-pay-1:%';
  f := public.record_referral_commission(a, 'prepaid', 10000, 'cs-pay-1', null, null);
  if (f->>'fund_cents')::bigint <> 2000 then raise exception 'FALHOU 4 (fundo 20%% de R$ 100 sem indicador): %', f; end if;
  if not exists (select 1 from public.reward_budget_entries where ref = 'fund:cs-pay-1:' || a::text || ':prepaid' and amount_cents = 2000 and kind = 'credit') then
    raise exception 'FALHOU 4b (fundo não entrou no orçamento)';
  end if;
  raise notice 'OK: pagamento sem indicador funda 20%% da receita';

  -- 4) Reentrega do mesmo pagamento NÃO funda de novo
  f := public.record_referral_commission(a, 'prepaid', 10000, 'cs-pay-1', null, null);
  if (f->>'fund_cents')::bigint <> 0 then raise exception 'FALHOU 5 (reentrega não pode fundar de novo): %', f; end if;
  if (select count(*) from public.reward_budget_entries where ref like 'fund:cs-pay-1:%') <> 1 then
    raise exception 'FALHOU 5b (entrada de fundo duplicada)';
  end if;
  raise notice 'OK: reentrega do pagamento não duplica o fundo';

  -- 5) Com indicador: pagamento de R$ 100 de quem tem upline. Comissão Bronze 25% → líquida R$ 75 → fundo R$ 15
  update public.profiles set upline_id = b where id = a and (upline_id is distinct from b);
  f := public.record_referral_commission(a, 'prepaid', 10000, 'cs-pay-2', null, null);
  if (f->>'fund_cents')::bigint <> 1500 then raise exception 'FALHOU 6 (fundo deveria ser 20%% da líquida = R$ 15): %', f; end if;
  raise notice 'OK: fundo sai da receita LÍQUIDA (depois da comissão): R$ 15 de R$ 100 com comissão de 25%%';

  -- 6) Painel de caixa do mês mostra a receita, a comissão e o fundo deste teste
  f := public.admin_fund_overview(per);
  if (f->>'gross_cents')::bigint < 20000 then raise exception 'FALHOU 7 (receita do mês no painel): %', f; end if;
  if (f->>'fund_cents')::bigint < 3500 then raise exception 'FALHOU 7b (fundo do mês no painel): %', f; end if;
  if (f->>'fund_percent_bp')::int <> 2000 then raise exception 'FALHOU 7c (percentual): %', f; end if;
  raise notice 'OK: painel de caixa do mês soma receita, comissões e fundo: %', f;

  -- 7) Fundo esgotado: ganho para com budget_empty (a trava automática)
  insert into public.reward_budget_entries (period, kind, amount_cents, ref, note)
    values (per, 'debit', public._budget_available(), 'test-zerar', 'zerar orçamento de teste');
  g := public.grant_promo_earning(b, 'cs_saldo_teste', 'vazio');
  if g->>'reason' <> 'budget_empty' then raise exception 'FALHOU 8 (sem fundo não paga): %', g; end if;
  raise notice 'OK: sem fundo, o ganho para (budget_empty)';
end $$;
rollback;
