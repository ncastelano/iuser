-- Cenários do "NENHUM RASTRO" da pausa de conta (migration 20261130000222). Transação DESFEITA no fim.
-- Uso (só LOCAL/staging): docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/account_pause_traces_scenarios.sql
-- Cada checagem falha com RAISE EXCEPTION se não bater; passou = aparece "OK ..." nos NOTICE.
-- Supõe a massa de account_pause_scenarios.sql (mesma função de pausa); aqui ela é montada de novo, do zero.

begin;

insert into auth.users (id) values
    ('b1000000-0000-4000-8000-000000000001'),  -- dona que vai pausar
    ('b1000000-0000-4000-8000-000000000002');  -- outra pessoa
update public.profiles set name = 'Dona Rastro', "profileSlug" = 'teste-dona-rastro', live_location = true, show_location = true
    where id = 'b1000000-0000-4000-8000-000000000001';
update public.profiles set name = 'Outra Rastro', "profileSlug" = 'teste-outra-rastro'
    where id = 'b1000000-0000-4000-8000-000000000002';
insert into public.stores (id, name, "storeSlug", owner_id)
    values ('b2000000-0000-4000-8000-000000000001', 'Loja Rastro', 'teste-loja-rastro', 'b1000000-0000-4000-8000-000000000002');
insert into public.products (id, name, slug, price, type, owner_id, store_id)
    values ('b3000000-0000-4000-8000-000000000001', 'Produto da outra', 'teste-produto-rastro', 10, 'physical',
            'b1000000-0000-4000-8000-000000000002', 'b2000000-0000-4000-8000-000000000001');
-- rastros DA dona (ela vai pausar): comentário no perfil da outra, seguir a outra, avaliação do produto da outra, localização ao vivo
insert into public.comments (content, profile_id, comment_type, profile_target_id)
    values ('comentário de teste', 'b1000000-0000-4000-8000-000000000001', 'profile', 'b1000000-0000-4000-8000-000000000002');
insert into public.follows (follower_id, following_id)
    values ('b1000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000002');
insert into public.product_reviews (product_id, profile_id, rating)
    values ('b3000000-0000-4000-8000-000000000001', 'b1000000-0000-4000-8000-000000000001', 5);
insert into public.profile_live_location (profile_id, lat, lng, updated_at)
    values ('b1000000-0000-4000-8000-000000000001', -8.76, -63.9, now());

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
end $$;
create or replace function pg_temp.as_user(uid uuid) returns void language plpgsql as $$
begin
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
end $$;
create or replace function pg_temp.as_admin() returns void language plpgsql as $$
begin
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
end $$;
create or replace function pg_temp.check(label text, expected bigint, actual bigint) returns void language plpgsql as $$
begin
    if expected is distinct from actual then
        raise exception 'FALHOU %: esperado %, veio %', label, expected, actual;
    end if;
    raise notice 'OK %', label;
end $$;

-- antes: os rastros aparecem para um visitante
select pg_temp.as_anon();
select pg_temp.check('antes: anon vê o comentário', 1, (select count(*) from public.comments where profile_id = 'b1000000-0000-4000-8000-000000000001'));
select pg_temp.check('antes: anon vê o seguir', 1, (select count(*) from public.follows where follower_id = 'b1000000-0000-4000-8000-000000000001'));
select pg_temp.check('antes: anon vê a avaliação', 1, (select count(*) from public.product_reviews where profile_id = 'b1000000-0000-4000-8000-000000000001'));
select pg_temp.check('antes: anon vê a localização ao vivo (função pública)', 1, (select count(*) from public.get_live_location_for(array['b1000000-0000-4000-8000-000000000001'::uuid])));

-- a dona pausa
select pg_temp.as_user('b1000000-0000-4000-8000-000000000001');
select pg_temp.check('dona pausa', 1, (select (set_account_paused(true) ->> 'paused')::boolean::int));
select pg_temp.check('dona: o próprio comentário continua visível para ela', 1, (select count(*) from public.comments where profile_id = 'b1000000-0000-4000-8000-000000000001'));

-- depois: nenhum rastro para os outros
select pg_temp.as_anon();
select pg_temp.check('pausada: anon não vê o comentário', 0, (select count(*) from public.comments where profile_id = 'b1000000-0000-4000-8000-000000000001'));
select pg_temp.check('pausada: anon não vê o seguir', 0, (select count(*) from public.follows where follower_id = 'b1000000-0000-4000-8000-000000000001'));
select pg_temp.check('pausada: anon não vê a avaliação', 0, (select count(*) from public.product_reviews where profile_id = 'b1000000-0000-4000-8000-000000000001'));
select pg_temp.check('pausada: anon não vê a localização ao vivo', 0, (select count(*) from public.profile_live_location where profile_id = 'b1000000-0000-4000-8000-000000000001'));
select pg_temp.check('pausada: função pública não devolve a localização', 0, (select count(*) from public.get_live_location_for(array['b1000000-0000-4000-8000-000000000001'::uuid])));
-- o seguir some dos dois lados: quem a dona segue (a outra) também não mostra o seguidor pausado
select pg_temp.as_user('b1000000-0000-4000-8000-000000000002');
select pg_temp.check('pausada: a outra pessoa não vê o seguir da dona', 0, (select count(*) from public.follows where follower_id = 'b1000000-0000-4000-8000-000000000001'));

-- despausar: volta tudo
select pg_temp.as_user('b1000000-0000-4000-8000-000000000001');
select pg_temp.check('dona despausa', 0, (select (set_account_paused(false) ->> 'paused')::boolean::int));
select pg_temp.as_anon();
select pg_temp.check('despausada: comentário de volta', 1, (select count(*) from public.comments where profile_id = 'b1000000-0000-4000-8000-000000000001'));
select pg_temp.check('despausada: seguir de volta', 1, (select count(*) from public.follows where follower_id = 'b1000000-0000-4000-8000-000000000001'));
select pg_temp.check('despausada: localização de volta (função pública)', 1, (select count(*) from public.get_live_location_for(array['b1000000-0000-4000-8000-000000000001'::uuid])));

select pg_temp.as_admin();
rollback;
