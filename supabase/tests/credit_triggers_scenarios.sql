-- Gatilhos do crédito promocional: atribuição, ativação, retenção e cadastro (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/credit_triggers_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

do $$ declare dono uuid := gen_random_uuid(); cli uuid := gen_random_uuid(); cli2 uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (dono, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-gt-dono@exemplo.test', jsonb_build_object('name', 'Dona GT', 'profileSlug', 'teste-gt-dono-' || left(dono::text, 8)), now(), now()),
    (cli, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-gt-cli@exemplo.test', jsonb_build_object('name', 'Cliente GT', 'profileSlug', 'teste-gt-cli-' || left(cli::text, 8)), now(), now()),
    (cli2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-gt-cli2@exemplo.test', jsonb_build_object('name', 'Cliente GT2', 'profileSlug', 'teste-gt-cli2-' || left(cli2::text, 8)), now(), now());
  create temp table _p on commit drop as select dono, cli, cli2;
  insert into public.reward_budget_entries (period, kind, amount_cents, ref, note) values (to_char(now(),'YYYY-MM'), 'credit', 100000, 'teste-gt-orc', 'teste');
end $$;

-- 1) atribuição pelo perfil da dona: cliente novo é atribuído
do $$ declare d uuid; c uuid; r jsonb; begin
  select dono, cli into d, c from _p;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  r := public.register_customer_source((select "profileSlug" from public.profiles where id = d), 'perfil');
  insert into _ok values (1, 'cliente novo é atribuído pelo link do perfil', r->>'attributed' = 'true'
    and exists (select 1 from public.customer_attributions where profile_id = c and referrer_id = d));
end $$;

-- 2) não atribui duas vezes nem a si mesmo
do $$ declare d uuid; c uuid; r jsonb; begin
  select dono, cli into d, c from _p;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  r := public.register_customer_source((select "profileSlug" from public.profiles where id = d), 'catalogo');
  insert into _ok values (2, 'não atribui de novo (a primeira vale)', r->>'reason' = 'already');
end $$;

-- 3) primeira compra paga de R$ 30 com outro (não a dona) ativa: paga R$ 1 ao referrer
do $$ declare d uuid; c uuid; before_bal bigint; begin
  select dono, cli into d, c from _p;
  before_bal := public._promo_balance(d);
  perform public._credit_customer_activity(c, gen_random_uuid(), 30, 'pedido-1', now());
  insert into _ok values (3, 'primeira compra de R$ 30 ativa e paga R$ 2',
    public._promo_balance(d) = before_bal + 200 and (select activated_at is not null from public.customer_attributions where profile_id = c));
end $$;

-- 4) a mesma compra não paga de novo (referência repetida)
do $$ declare d uuid; c uuid; before_bal bigint; begin
  select dono, cli into d, c from _p;
  before_bal := public._promo_balance(d);
  perform public._credit_customer_activity(c, gen_random_uuid(), 30, 'pedido-1', now());
  insert into _ok values (4, 'mesmo pedido não paga duas vezes', public._promo_balance(d) = before_bal);
end $$;

-- 5) a dona vendendo para o próprio cliente atribuído não paga
do $$ declare d uuid; c2 uuid; before_bal bigint; r jsonb; begin
  select dono, cli2 into d, c2 from _p;
  perform set_config('request.jwt.claims', json_build_object('sub', c2, 'role', 'authenticated')::text, true);
  r := public.register_customer_source((select "profileSlug" from public.profiles where id = d), 'perfil');
  before_bal := public._promo_balance(d);
  perform public._credit_customer_activity(c2, d, 50, 'pedido-autocompra', now());
  insert into _ok values (5, 'quem trouxe não ganha por vender a quem trouxe', r->>'attributed' = 'true' and public._promo_balance(d) = before_bal);
end $$;

-- 6) (B2) a retenção foi desligada: segunda compra em 30 dias não paga nada
do $$ declare d uuid; c uuid; before_bal bigint; begin
  select dono, cli into d, c from _p;
  before_bal := public._promo_balance(d);
  perform public._credit_customer_activity(c, gen_random_uuid(), 40, 'pedido-2', now());
  insert into _ok values (6, 'segunda compra em 30 dias não paga (retenção desligada)',
    public._promo_balance(d) = before_bal and (select retained_at is null from public.customer_attributions where profile_id = c));
end $$;

-- 7) depois de retido, mais compras não pagam
do $$ declare d uuid; c uuid; before_bal bigint; begin
  select dono, cli into d, c from _p;
  before_bal := public._promo_balance(d);
  perform public._credit_customer_activity(c, gen_random_uuid(), 40, 'pedido-3', now());
  insert into _ok values (7, 'depois da retenção nada mais é pago', public._promo_balance(d) = before_bal);
end $$;

-- 8) compra abaixo de R$ 20 não ativa
do $$ declare d uuid; c2 uuid; before_bal bigint; begin
  select dono, cli2 into d, c2 from _p;
  before_bal := public._promo_balance(d);
  perform public._credit_customer_activity(c2, gen_random_uuid(), 5, 'pedido-pequeno', now());
  insert into _ok values (8, 'compra de R$ 5 não ativa o cliente',
    public._promo_balance(d) = before_bal and (select activated_at is null from public.customer_attributions where profile_id = c2));
end $$;

-- 9) cadastro de motorista completo paga uma vez (tick)
do $$ declare d uuid := gen_random_uuid(); before_bal bigint; n1 int; n2 int; begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (d, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-gt-mot@exemplo.test', jsonb_build_object('name', 'Motorista GT', 'profileSlug', 'teste-gt-mot-' || left(d::text, 8)), now(), now());
  insert into public.driver_vehicles (driver_id, vehicle_kind, car_model, car_plate, driver_photo_url, car_photo_url, vehicle_slug)
    values (d, 'carro', 'Gol', 'TST0001', 'https://x.test/selfie.jpg', 'https://x.test/carro.jpg', 'teste-gt-carro-' || left(d::text, 8));
  insert into public.driver_payout_keys (driver_id, pix_key_type, pix_key) values (d, 'cpf', '12345678909');
  before_bal := public._promo_balance(d);
  n1 := public.credit_earnings_tick();
  n2 := public.credit_earnings_tick();
  insert into _ok values (9, 'motorista completo ganha o cadastro uma vez',
    public._promo_balance(d) = before_bal + 1000 and n2 = 0 and n1 >= 1);
end $$;

-- 10) gatilhos estão ligados em pedidos e corridas
insert into _ok values (10, 'gatilhos de pedido pago e corrida concluída existem',
  exists (select 1 from pg_trigger where tgname = 'trg_credit_on_order_paid' and not tgisinternal)
  and exists (select 1 from pg_trigger where tgname = 'trg_credit_on_ride_completed' and not tgisinternal));

select * from _ok order by n;
select count(*) filter (where ok) as passaram, count(*) as total from _ok;
rollback;
