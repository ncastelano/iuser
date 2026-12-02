-- iUser Conquistas, etapa 8 — recompensas, orçamento, créditos promocionais e resgates (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/conquistas_etapa8_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

do $$ declare a uuid := gen_random_uuid(); adm uuid := public.get_default_upline_id(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e8-a@exemplo.test', jsonb_build_object('name', 'Pessoa E8', 'profileSlug', 'teste-e8-' || left(a::text, 8)), now(), now());
  create temp table _p on commit drop as select a as pessoa, adm as admin;
end $$;

-- helper: a pessoa de teste chama o app (como ela mesma)
create or replace function pg_temp.como(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- 1) sem orçamento, o crédito não sai (e não cria nada)
do $$ declare pe uuid; ok boolean := false; begin
  select pessoa into pe from _p;
  perform public._award_points(pe, 'purchase_completed', 'teste-e8-compra-1');  -- dá a conquista "primeira-compra"
  perform pg_temp.como(pe);
  begin perform public.redeem_reward('credito-5'); exception when sqlstate '22023' then ok := true; end;
  reset role;
  insert into _ok values (1, 'sem orçamento, o resgate é recusado', ok and public._promo_balance(pe) = 0);
end $$;

-- 2) o dono lança orçamento; o resgate de crédito debita, e o saldo promocional sobe
do $$ declare pe uuid; adm uuid; before_av bigint; begin
  select pessoa, admin into pe, adm from _p;
  perform public.admin_budget_add(adm, to_char(now(), 'YYYY-MM'), 10000, 'teste');
  before_av := public._budget_available();
  perform pg_temp.como(pe);
  perform public.redeem_reward('credito-5');
  reset role;
  insert into _ok values (2, 'crédito sai, sobe o saldo promocional e debita o orçamento',
    public._promo_balance(pe) = 500 and public._budget_available() = before_av - 500);
end $$;

-- 3) não resgata a mesma recompensa duas vezes (uma por pessoa)
do $$ declare pe uuid; ok boolean := false; begin
  select pessoa into pe from _p;
  perform pg_temp.como(pe);
  begin perform public.redeem_reward('credito-5'); exception when sqlstate '22023' then ok := true; end;
  reset role;
  insert into _ok values (3, 'não resgata a mesma recompensa duas vezes', ok and public._promo_balance(pe) = 500);
end $$;

-- 4) recompensa física exige a conquista (primeira venda): sem ela, recusa
do $$ declare pe uuid; ok boolean := false; begin
  select pessoa into pe from _p;
  perform pg_temp.como(pe);
  begin perform public.redeem_reward('camiseta-iuser'); exception when sqlstate '42501' then ok := true; end;
  reset role;
  insert into _ok values (4, 'sem a conquista exigida, o físico é recusado', ok);
end $$;

-- 5) com a conquista, o físico entra como pedido (debita o custo) e some do estoque
do $$ declare pe uuid; adm uuid; av0 bigint; st0 int; begin
  select pessoa, admin into pe, adm from _p;
  perform public._award_points(pe, 'sale_completed', 'teste-e8-venda-1');  -- dá "primeira-venda"
  av0 := public._budget_available();
  st0 := (select stock_used from public.rewards where code = 'camiseta-iuser');
  perform pg_temp.como(pe);
  perform public.redeem_reward('camiseta-iuser');
  reset role;
  insert into _ok values (5, 'físico vira pedido, debita o custo e usa 1 do estoque',
    exists (select 1 from public.reward_redemptions where profile_id = pe and reward_code = 'camiseta-iuser' and status = 'requested')
    and public._budget_available() = av0 - 3500
    and (select stock_used from public.rewards where code = 'camiseta-iuser') = st0 + 1);
end $$;

-- 6) cancelar o físico devolve o custo e o estoque
do $$ declare pe uuid; adm uuid; rid uuid; av0 bigint; st0 int; begin
  select pessoa, admin into pe, adm from _p;
  select id into rid from public.reward_redemptions where profile_id = pe and reward_code = 'camiseta-iuser';
  av0 := public._budget_available();
  st0 := (select stock_used from public.rewards where code = 'camiseta-iuser');
  perform public.admin_redemption_status(adm, rid, 'cancelled');
  insert into _ok values (6, 'cancelar devolve o custo e o estoque',
    public._budget_available() = av0 + 3500 and (select stock_used from public.rewards where code = 'camiseta-iuser') = st0 - 1);
end $$;

-- 7) estoque zerado: nenhum resgate (mesmo com saldo e conquista)
do $$ declare pe uuid; adm uuid; ok boolean := false; begin
  select pessoa, admin into pe, adm from _p;
  perform public.admin_reward_upsert(adm, 'camiseta-iuser', jsonb_build_object('stock', 0));
  perform pg_temp.como(pe);
  begin perform public.redeem_reward('camiseta-iuser'); exception when sqlstate '22023' then ok := true; end;
  reset role;
  insert into _ok values (7, 'estoque zerado: o físico não sai', ok);
  perform public.admin_reward_upsert(adm, 'camiseta-iuser', jsonb_build_object('stock', 50));
end $$;

-- 8) "pausar" as recompensas bloqueia tudo
do $$ declare pe uuid; ok boolean := false; begin
  select pessoa into pe from _p;
  update public.reward_settings set enabled = false where id = 1;
  perform pg_temp.como(pe);
  begin perform public.redeem_reward('credito-5'); exception when sqlstate '22023' then ok := true; end;
  reset role;
  update public.reward_settings set enabled = true where id = 1;
  insert into _ok values (8, 'com as recompensas pausadas, nada sai', ok);
end $$;

-- 9) o app não escreve no orçamento, no saldo nem chama as funções do dono
do $$ begin
  insert into _ok values (9, 'app não mexe no orçamento, no saldo nem no administrador',
    not has_table_privilege('authenticated', 'public.reward_budget_entries', 'INSERT')
    and not has_table_privilege('authenticated', 'public.promo_credit_ledger', 'INSERT')
    and not has_table_privilege('anon', 'public.reward_redemptions', 'SELECT')
    and not has_function_privilege('authenticated', 'public.admin_budget_add(uuid,text,integer,text)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.redeem_reward(text)', 'EXECUTE'));
end $$;

select n, nome, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
