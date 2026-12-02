-- iUser Conquistas — base das missões: patentes únicas, favoritos e tempo online (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/missoes_base_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

do $$ declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-mb-a@exemplo.test', jsonb_build_object('name', 'Pessoa MB', 'profileSlug', 'teste-mb-' || left(a::text, 8)), now(), now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-mb-b@exemplo.test', jsonb_build_object('name', 'Motorista MB', 'profileSlug', 'teste-mbd-' || left(b::text, 8)), now(), now());
  create temp table _p on commit drop as select a as pessoa, b as motorista;
end $$;

create or replace function pg_temp.como(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

-- 1) uma escala só: 500 XP é Prata em qualquer uma das quatro trilhas; 499 ainda é Bronze
do $$ declare pe uuid; begin
  select pessoa into pe from _p;
  insert into public.profile_track_points (profile_id, track, total) values (pe, 'comerciante', 499) on conflict (profile_id, track) do update set total = 499;
  insert into public.profile_track_points (profile_id, track, total) values (pe, 'motorista', 500) on conflict (profile_id, track) do update set total = 500;
  insert into _ok values (1, 'mesma escala nas trilhas: 499 é Bronze, 500 é Prata',
    public.track_rank_info(pe, 'comerciante')->>'name' = 'Bronze' and public.track_rank_info(pe, 'motorista')->>'name' = 'Prata');
end $$;

-- 2) o título de Vendedor Prata agora pede 500 XP
do $$ begin
  insert into _ok values (2, 'título Vendedor Prata pede 500 XP',
    (select rule_value from public.achievements where code = 'vendedor-prata') = 500);
end $$;

-- 3) favorito de produto liga e desliga; produto inexistente é recusado
do $$ declare pe uuid; prod uuid; r1 boolean; r2 boolean; bad boolean := false; begin
  select pessoa into pe from _p;
  select id into prod from public.products where is_active limit 1;
  PERFORM pg_temp.como(pe);
  r1 := public.toggle_product_favorite(prod);
  r2 := public.toggle_product_favorite(prod);
  begin perform public.toggle_product_favorite(gen_random_uuid()); exception when sqlstate 'P0002' then bad := true; end;
  reset role;
  insert into _ok values (3, 'favorito de produto liga, desliga e recusa produto inexistente',
    r1 = true and r2 = false and bad and not exists (select 1 from public.product_favorites where profile_id = pe));
end $$;

-- 4) favorito de motorista: liga, desliga; não favorita a si mesmo
do $$ declare pe uuid; mo uuid; r1 boolean; self_bad boolean := false; begin
  select pessoa, motorista into pe, mo from _p;
  PERFORM pg_temp.como(pe);
  r1 := public.toggle_driver_favorite(mo);
  begin perform public.toggle_driver_favorite(pe); exception when sqlstate '22023' then self_bad := true; end;
  reset role;
  insert into _ok values (4, 'favorito de motorista liga e não aceita a própria conta',
    r1 = true and self_bad and exists (select 1 from public.driver_favorites where profile_id = pe and driver_profile_id = mo));
end $$;

-- 5) tempo online: só com modo motorista ligado; uma batida a cada 4 minutos soma 4
do $$ declare mo uuid; m0 int; m1 int; m2 int; begin
  select motorista into mo from _p;
  PERFORM pg_temp.como(mo);
  m0 := public.record_driver_online();
  reset role;
  set local session_replication_role = replica;  -- prepara o modo motorista sem exigir o veículo (só dentro desta transação)
  insert into public.driver_pricing (driver_id, driver_mode_active, pricing_mode) values (mo, true, 'platform') on conflict (driver_id) do update set driver_mode_active = true;
  set local session_replication_role = origin;
  PERFORM pg_temp.como(mo);
  m1 := public.record_driver_online();
  m2 := public.record_driver_online();   -- logo depois: não soma de novo
  reset role;
  insert into _ok values (5, 'tempo online só com modo motorista, 4 min por batida, sem contar em dobro',
    m0 = 0 and m1 = 4 and m2 = 4);
end $$;

-- 6) o app não grava direto: nem favorito, nem tempo online, nem patente
do $$ begin
  insert into _ok values (6, 'app não grava favoritos nem tempo online direto',
    not has_table_privilege('authenticated', 'public.product_favorites', 'INSERT')
    and not has_table_privilege('authenticated', 'public.driver_favorites', 'INSERT')
    and not has_table_privilege('authenticated', 'public.driver_online_minutes', 'INSERT')
    and not has_table_privilege('anon', 'public.driver_online_minutes', 'SELECT'));
end $$;

select n, nome, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
