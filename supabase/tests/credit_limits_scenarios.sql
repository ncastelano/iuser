-- Cenários dos limites do crédito (teto diário, limite por regra no dia e no mês). Transação desfeita: só LOCAL.
begin;
update public.credit_settings set missions_min_paid_plans = 0, asaas_balance_cents = 1000000000000, asaas_balance_at = now() where id = 1;
insert into public.reward_budget_entries (period, kind, amount_cents, ref, note)
values (to_char(now() at time zone 'America/Porto_Velho', 'YYYY-MM'), 'credit', 100000000, 'test-limits', 'fixture');
do $$
declare
  p uuid := (select id from public.profiles order by id limit 1);
  g jsonb;
  i int;
begin
  update public.credit_settings set monthly_cap_cents = 30000, daily_cap_cents = 5000 where id = 1;
  insert into public.credit_earning_rules (code, label, amount_cents, once_per_profile, sort_order, daily_limit, monthly_limit)
    values ('teste_limite', 'teste', 2000, false, 990, 2, 4)
    on conflict (code) do update set amount_cents = 2000, is_active = true, daily_limit = 2, monthly_limit = 4, once_per_profile = false;

  -- Limite por dia da regra: 2 por dia; a 3ª do dia é recusada
  g := public.grant_promo_earning(p, 'teste_limite', 'd1');
  if g->>'reason' <> 'granted' then raise exception 'FALHOU 1: %', g; end if;
  g := public.grant_promo_earning(p, 'teste_limite', 'd2');
  if g->>'reason' <> 'granted' then raise exception 'FALHOU 2: %', g; end if;
  g := public.grant_promo_earning(p, 'teste_limite', 'd3');
  if g->>'reason' <> 'rule_daily_limit' then raise exception 'FALHOU 3 (deveria bater o limite diário): %', g; end if;
  raise notice 'OK: limite por dia da regra recusa a 3ª';

  -- Teto diário de R$ 50 (5000) somando regras: já são 4000; a próxima de 2000 sai parcial de 1000
  update public.credit_earning_rules set daily_limit = null, monthly_limit = null where code = 'teste_limite';
  g := public.grant_promo_earning(p, 'teste_limite', 'd4');
  if g->>'reason' <> 'partial_cap' or (g->>'amount_cents')::int <> 1000 then raise exception 'FALHOU 4 (parcial pelo teto diário): %', g; end if;
  g := public.grant_promo_earning(p, 'teste_limite', 'd5');
  if g->>'reason' <> 'daily_cap' then raise exception 'FALHOU 5 (teto diário esgotado): %', g; end if;
  raise notice 'OK: teto diário de R$ 50 corta o dia e paga parcial';

  -- No dia seguinte o teto diário zera (simulado: mexe na data dos lançamentos de hoje)
  update public.promo_credit_ledger set created_at = created_at - interval '1 day' where profile_id = p and ref like 'earn:teste_limite:%';
  g := public.grant_promo_earning(p, 'teste_limite', 'd6');
  if g->>'granted' <> 'true' then raise exception 'FALHOU 6 (dia seguinte deveria liberar): %', g; end if;
  raise notice 'OK: no dia seguinte o teto diário zera';

  -- Limite por mês da regra: 4 no mês; a 5ª é recusada
  update public.promo_credit_ledger set created_at = created_at - interval '1 day' where profile_id = p and ref like 'earn:teste_limite:%';
  update public.credit_earning_rules set monthly_limit = 4 where code = 'teste_limite';
  update public.promo_credit_ledger set created_at = now() where profile_id = p and ref like 'earn:teste_limite:%';
  update public.credit_settings set daily_cap_cents = 100000 where id = 1;
  g := public.grant_promo_earning(p, 'teste_limite', 'm-extra');
  if g->>'reason' <> 'rule_monthly_limit' then raise exception 'FALHOU 7 (limite mensal): %', g; end if;
  raise notice 'OK: limite por mês da regra recusa a 5ª no mês';
end $$;
rollback;
