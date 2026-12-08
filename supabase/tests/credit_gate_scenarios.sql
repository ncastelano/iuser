-- Cenários do portão das missões de crédito (20261130000233). Transação desfeita: só LOCAL.
begin;
do $$
declare
  a uuid := (select id from public.profiles order by id limit 1);
  g jsonb;
  pagos int;
begin
  insert into public.reward_budget_entries (period, kind, amount_cents, ref, note)
    values (to_char(now() at time zone 'America/Porto_Velho', 'YYYY-MM'), 'credit', 1000000, 'test-gate-budget', 'fixture');
  update public.credit_settings set daily_cap_cents = 100000, monthly_cap_cents = 100000 where id = 1;

  -- 1) Portão fechado por falta de planos pagos
  select count(distinct paying_user) into pagos from public.plan_revenue_ledger where gross_cents > 0;
  update public.credit_settings set missions_min_paid_plans = pagos + 1, asaas_balance_cents = 10000000, asaas_balance_at = now() where id = 1;
  g := public.grant_promo_earning(a, 'cliente_trazido', 'gate-1');
  if g->>'reason' <> 'gate_closed' then raise exception 'FALHOU 1 (sem planos pagos suficientes o portão fecha): %', g; end if;
  raise notice 'OK: sem planos pagos suficientes, o crédito promocional fica fechado';

  -- 2) Planos suficientes e saldo Asaas fresco: abre
  update public.credit_settings set missions_min_paid_plans = pagos where id = 1;
  g := public.grant_promo_earning(a, 'cliente_trazido', 'gate-2');
  if g->>'granted' <> 'true' then raise exception 'FALHOU 2 (portão aberto deve pagar): %', g; end if;
  raise notice 'OK: com planos e saldo Asaas, o crédito é concedido';

  -- 3) Leitura do Asaas com mais de 2 horas fecha o portão
  update public.credit_settings set asaas_balance_at = now() - interval '3 hours' where id = 1;
  g := public.grant_promo_earning(a, 'cliente_trazido', 'gate-3');
  if g->>'reason' <> 'gate_closed' then raise exception 'FALHOU 3 (leitura velha fecha o portão): %', g; end if;
  raise notice 'OK: leitura do Asaas com mais de 2 horas fecha o portão';

  -- 4) Saldo Asaas abaixo do orçamento disponível fecha o portão
  update public.credit_settings set asaas_balance_at = now(), asaas_balance_cents = 0 where id = 1;
  g := public.grant_promo_earning(a, 'cliente_trazido', 'gate-4');
  if g->>'reason' <> 'gate_closed' then raise exception 'FALHOU 4 (sem dinheiro na Asaas o portão fecha): %', g; end if;
  raise notice 'OK: saldo Asaas abaixo do orçamento fecha o portão';

end $$;
rollback;
