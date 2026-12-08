-- Crédito promocional por ação e saque por Pix (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/credit_earnings_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

do $$ declare a uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-cr-a@exemplo.test', jsonb_build_object('name', 'Pessoa CR', 'profileSlug', 'teste-cr-' || left(a::text, 8)), now(), now());
  create temp table _p on commit drop as select a as pessoa;
end $$;

-- identidade só pelo JWT (auth.uid() lê daqui); sem SET ROLE, que derruba o Postgres local
create or replace function pg_temp.como(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
end $$;

-- 1) sem orçamento, nada é concedido
do $$ declare pe uuid; r jsonb; begin
  select pessoa into pe from _p;
  r := public.grant_promo_earning(pe, 'cadastro_loja', 'loja-1');
  insert into _ok values (1, 'sem orçamento, o ganho não é concedido', r->>'reason' = 'budget_empty' and public._promo_balance(pe) = 0);
end $$;

-- 2) com orçamento: cadastro concede R$ 10, debita o orçamento e sobe o saldo
do $$ declare pe uuid; avail bigint; r jsonb; begin
  select pessoa into pe from _p;
  insert into public.reward_budget_entries (period, kind, amount_cents, ref, note) values (to_char(now(),'YYYY-MM'), 'credit', 50000, 'teste-cr-orc', 'teste');
  avail := public._budget_available();
  r := public.grant_promo_earning(pe, 'cadastro_loja', 'loja-1');
  insert into _ok values (2, 'cadastro concede R$ 10 e debita o orçamento',
    r->>'granted' = 'true' and public._promo_balance(pe) = 1000 and public._budget_available() = avail - 1000);
end $$;

-- 3) a mesma loja não ganha o cadastro de novo (uma vez por pessoa)
do $$ declare pe uuid; r jsonb; begin
  select pessoa into pe from _p;
  r := public.grant_promo_earning(pe, 'cadastro_loja', 'loja-2');
  insert into _ok values (3, 'cadastro só vale uma vez por pessoa', r->>'reason' = 'already_granted' and public._promo_balance(pe) = 1000);
end $$;

-- 4) cliente novo: a mesma referência não paga duas vezes; referências diferentes pagam cada uma
do $$ declare pe uuid; r1 jsonb; r2 jsonb; r3 jsonb; begin
  select pessoa into pe from _p;
  r1 := public.grant_promo_earning(pe, 'cliente_trazido', 'cliente-x');
  r2 := public.grant_promo_earning(pe, 'cliente_trazido', 'cliente-x');
  r3 := public.grant_promo_earning(pe, 'cliente_trazido', 'cliente-y');
  insert into _ok values (4, 'cliente novo paga uma vez por cliente, não por tentativa',
    r1->>'granted' = 'true' and r2->>'reason' = 'duplicate' and r3->>'granted' = 'true' and public._promo_balance(pe) = 1400);
end $$;

-- 5) regra desligada ou pausa geral não concedem
do $$ declare pe uuid; r jsonb; begin
  select pessoa into pe from _p;
  update public.credit_earning_rules set is_active = false where code = 'cadastro_motorista';
  r := public.grant_promo_earning(pe, 'cadastro_motorista', 'x');
  update public.credit_earning_rules set is_active = true where code = 'cadastro_motorista';
  insert into _ok values (5, 'regra desligada não concede', r->>'reason' = 'rule_off');
end $$;

-- 6) saque abaixo de R$ 100 é recusado
do $$ declare pe uuid; ok boolean := false; begin
  select pessoa into pe from _p;
  perform pg_temp.como(pe);
  begin perform public.request_promo_cashout('11122233344', 'cpf'); exception when sqlstate '22023' then ok := true; end;
  insert into _ok values (6, 'saque abaixo de R$ 100 é recusado', ok and public._promo_balance(pe) = 1400);
end $$;

-- 7) ao chegar em R$ 100, o saque debita o saldo e fica pendente; um segundo pedido é recusado
do $$ declare pe uuid; r jsonb; ok boolean := false; begin
  select pessoa into pe from _p;
  -- sobe o saldo até R$ 100+ com o cadastro de outra ação de teste
  insert into public.promo_credit_ledger (profile_id, amount_cents, reason, ref) values (pe, 9800, 'teste', 'teste-cr-ajuste');
  perform pg_temp.como(pe);
  r := public.request_promo_cashout('teste@exemplo.test', 'email');
  begin perform public.request_promo_cashout('teste@exemplo.test', 'email'); exception when sqlstate '22023' then ok := true; end;
  insert into _ok values (7, 'saque inteiro vira pendente e debita o saldo; segundo pedido é recusado',
    r->>'status' = 'pending' and ok and public._promo_balance(pe) = 0
    and exists (select 1 from public.promo_cashouts where profile_id = pe and status = 'pending'));
end $$;

-- 8) pagamento recusado devolve o saldo
do $$ declare pe uuid; cid uuid; r jsonb; begin
  select pessoa into pe from _p;
  select id into cid from public.promo_cashouts where profile_id = pe and status = 'pending';
  r := public.resolve_promo_cashout(cid, 'rejected', null, 'teste');
  insert into _ok values (8, 'saque recusado devolve o saldo inteiro (R$ 112,00 = 1400 + ajuste de 9800)',
    r->>'ok' = 'true' and public._promo_balance(pe) = 11200 and (select status from public.promo_cashouts where id = cid) = 'rejected');
end $$;

-- 9) saque pago não mexe no saldo e não pode ser decidido de novo
do $$ declare pe uuid; cid uuid; r jsonb; begin
  select pessoa into pe from _p;
  perform pg_temp.como(pe);
  perform public.request_promo_cashout('teste@exemplo.test', 'email');
  select id into cid from public.promo_cashouts where profile_id = pe and status = 'pending';
  r := public.resolve_promo_cashout(cid, 'paid', null, 'pago');
  insert into _ok values (9, 'saque pago não devolve o saldo e não se decide duas vezes',
    r->>'ok' = 'true' and public._promo_balance(pe) = 0
    and public.resolve_promo_cashout(cid, 'rejected', null, null)->>'reason' = 'already_resolved');
end $$;

-- 10) a pessoa não tem permissão de execução das funções de concessão e decisão
do $$ begin
  insert into _ok values (10, 'a pessoa não executa concessão nem decisão de saque',
    not has_function_privilege('authenticated', 'public.grant_promo_earning(uuid,text,text)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.resolve_promo_cashout(uuid,text,uuid,text)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.request_promo_cashout(text,text)', 'EXECUTE'));
end $$;

select * from _ok order by n;
select count(*) filter (where ok) as passaram, count(*) as total from _ok;
rollback;
