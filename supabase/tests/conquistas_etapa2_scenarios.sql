-- iUser Conquistas, etapa 2 — trilhas e XP por trilha (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/conquistas_etapa2_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

-- comprador, motorista e cliente NOVOS (sem histórico) + uma loja de terceiro
do $$ declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e2-a@exemplo.test', jsonb_build_object('name', 'Pessoa A', 'profileSlug', 'teste-e2-a-' || left(a::text, 8)), now(), now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e2-b@exemplo.test', jsonb_build_object('name', 'Pessoa B', 'profileSlug', 'teste-e2-b-' || left(b::text, 8)), now(), now());
  create temp table _p on commit drop as
  select a, b,
         (select s.owner_id from public.stores s where s.owner_id <> public.get_default_upline_id() order by s.id limit 1) as dono,
         (select s.id from public.stores s where s.owner_id <> public.get_default_upline_id() order by s.id limit 1) as loja;
end $$;

create or replace function pg_temp.xp(p uuid, t text) returns int language sql as
$$ select coalesce((select total from public.profile_track_points where profile_id = p and track = t), 0) $$;
create or replace function pg_temp.pessoa(p uuid) returns int language sql as
$$ select coalesce((select total from public.profile_points where profile_id = p), 0) $$;

-- 1) venda paga: o dono ganha XP de Comerciante, mas os pontos de pessoa dele não mudam; o comprador ganha Comunidade
do $$ declare p record; o uuid; xp0 int; pe0 int; begin
  select * into p from _p;
  xp0 := pg_temp.xp(p.dono, 'comerciante'); pe0 := pg_temp.pessoa(p.dono);
  insert into public.orders (checkout_id, store_id, buyer_id, status, total_amount) values (gen_random_uuid(), p.loja, p.a, 'preparing', 10) returning id into o;
  update public.orders set status = 'paid' where id = o;
  insert into _ok values (1, 'venda paga: XP de comerciante, pessoa igual',
    pg_temp.xp(p.dono, 'comerciante') = xp0 + 20 and pg_temp.pessoa(p.dono) = pe0 and pg_temp.xp(p.a, 'consumidor') > 0);
  create temp table _o on commit drop as select o as id, xp0 as xp0;
end $$;

-- 2) o pedido sai de pago: a venda é estornada da trilha
do $$ declare p record; o record; begin
  select * into p from _p; select * into o from _o;
  update public.orders set status = 'rejected' where id = o.id;
  insert into _ok values (2, 'estorno tira o XP de comerciante', pg_temp.xp(p.dono, 'comerciante') = o.xp0);
end $$;

-- 3) corrida concluída: motorista ganha Motorista; passageiro ganha Comunidade (que conta como pessoa)
do $$ declare p record; r uuid; pe0 int; begin
  select * into p from _p;
  pe0 := pg_temp.pessoa(p.a);
  insert into public.ride_requests (requester_id, ride_type, origin_address, destination_address, status) values (p.a, 'pessoa', 'Rua A', 'Rua B', 'pending') returning id into r;
  update public.ride_requests set driver_id = p.b, status = 'accepted' where id = r;
  update public.ride_requests set status = 'completed' where id = r;
  insert into _ok values (3, 'corrida: motorista e passageiro ganham',
    pg_temp.xp(p.b, 'motorista') = 20 and pg_temp.pessoa(p.a) = pe0 + 10 and pg_temp.pessoa(p.b) = 0);
end $$;

-- 4) corrida no mesmo aparelho (motorista = aparelho do passageiro) não dá XP
do $$ declare p record; r uuid; x0 int; h text := public._device_hash('99999999-8888-7777-6666-555555555555'); begin
  select * into p from _p;
  insert into public.account_devices (user_id, device_hash) values (p.a, h), (p.b, h) on conflict do nothing;
  x0 := pg_temp.xp(p.b, 'motorista');
  insert into public.ride_requests (requester_id, ride_type, origin_address, destination_address, status) values (p.a, 'pessoa', 'Rua C', 'Rua D', 'pending') returning id into r;
  update public.ride_requests set driver_id = p.b, status = 'accepted' where id = r;
  update public.ride_requests set status = 'completed' where id = r;
  insert into _ok values (4, 'mesmo aparelho: corrida não dá XP', pg_temp.xp(p.b, 'motorista') = x0);
  delete from public.account_devices where device_hash = h;
end $$;

-- 5) serviço concluído: quem presta ganha Prestador; se deixa de estar concluído, estorna
do $$ declare p record; ap uuid; x0 int; x1 int; begin
  select * into p from _p;
  x0 := pg_temp.xp(p.b, 'prestador');
  insert into public.appointments (customer_id, customer_slug, owner_id, owner_slug, date, time, service_name, direction, status)
  values (p.a, 'teste-a', p.b, 'teste-b', current_date, '10:00', 'Corte', 'incoming', 'confirmed') returning id into ap;
  update public.appointments set status = 'completed' where id = ap;
  x1 := pg_temp.xp(p.b, 'prestador');
  update public.appointments set status = 'cancelled' where id = ap;
  insert into _ok values (5, 'serviço concluído dá XP e estorna ao sair', x1 = x0 + 30 and pg_temp.xp(p.b, 'prestador') = x0);
end $$;

-- 6) estorno fica na trilha ORIGINAL mesmo se o admin muda a trilha da regra depois
do $$ declare p record; o uuid; x0 int; begin
  select * into p from _p;
  x0 := pg_temp.xp(p.dono, 'comerciante');
  insert into public.orders (checkout_id, store_id, buyer_id, status, total_amount) values (gen_random_uuid(), p.loja, p.a, 'preparing', 10) returning id into o;
  update public.orders set status = 'paid' where id = o;
  update public.point_rules set track = 'prestador' where action = 'sale_completed';
  update public.orders set status = 'rejected' where id = o;
  insert into _ok values (6, 'estorno herda a trilha do lançamento', pg_temp.xp(p.dono, 'comerciante') = x0);
  update public.point_rules set track = 'comerciante' where action = 'sale_completed';
end $$;

-- 7) trilha desligada não dá XP
do $$ declare p record; r uuid; x0 int; begin
  select * into p from _p;
  update public.xp_tracks set is_active = false where code = 'motorista';
  x0 := pg_temp.xp(p.b, 'motorista');
  insert into public.ride_requests (requester_id, ride_type, origin_address, destination_address, status) values (p.a, 'pessoa', 'Rua E', 'Rua F', 'pending') returning id into r;
  update public.ride_requests set driver_id = p.b, status = 'accepted' where id = r;
  update public.ride_requests set status = 'completed' where id = r;
  insert into _ok values (7, 'trilha desligada não pontua', pg_temp.xp(p.b, 'motorista') = x0);
  update public.xp_tracks set is_active = true where code = 'motorista';
end $$;

-- 8) totais batem com o livro (pessoa e trilhas) para todo mundo
do $$ begin
  insert into _ok values (8, 'totais = livro',
    not exists (select 1 from public.profile_points pp where pp.total <> coalesce((select sum(points) from public.profile_points_events e where e.profile_id = pp.profile_id and e.counts_person), 0))
    and not exists (select 1 from public.profile_track_points t where t.total <> coalesce((select sum(points) from public.profile_points_events e where e.profile_id = t.profile_id and e.track = t.track), 0)));
end $$;

-- 9) "Minha pontuação" devolve as trilhas com o XP da pessoa (como a própria pessoa)
do $$ declare p record; j jsonb; begin
  select * into p from _p;
  perform set_config('request.jwt.claims', json_build_object('sub', p.b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.get_my_points();
  reset role;
  insert into _ok values (9, 'get_my_points com trilhas',
    jsonb_array_length(j->'tracks') = 5 and (select (t->>'xp')::int from jsonb_array_elements(j->'tracks') t where t->>'code' = 'motorista') = pg_temp.xp(p.b, 'motorista'));
end $$;

-- 10) o app não lê as tabelas novas
do $$ begin
  insert into _ok values (10, 'tabelas sem acesso do app',
    not has_table_privilege('authenticated', 'public.xp_tracks', 'SELECT') and not has_table_privilege('authenticated', 'public.profile_track_points', 'SELECT')
    and not has_table_privilege('anon', 'public.profile_track_points', 'SELECT'));
end $$;

select n, nome, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
