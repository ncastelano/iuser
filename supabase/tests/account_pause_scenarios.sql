-- Cenários da PAUSA DE CONTA (migration 20261130000220). Roda numa transação que é DESFEITA no fim (nada fica no banco).
-- Uso (só LOCAL/staging): docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/account_pause_scenarios.sql
-- Cada checagem falha com RAISE EXCEPTION se não bater; passou = aparece "OK ..." nos NOTICE.

begin;

-- ---------- massa (como superusuário) ----------
insert into auth.users (id) values
    ('a1000000-0000-4000-8000-000000000001'),  -- dona que vai pausar
    ('a1000000-0000-4000-8000-000000000002');  -- outra pessoa que olha
-- o perfil nasce sozinho (gatilho em auth.users): só preenchemos o nome e o endereço
update public.profiles set name = 'Dona Pausa', "profileSlug" = 'teste-dona-pausa' where id = 'a1000000-0000-4000-8000-000000000001';
update public.profiles set name = 'Outra Pessoa', "profileSlug" = 'teste-outra-pausa' where id = 'a1000000-0000-4000-8000-000000000002';
insert into public.stores (id, name, "storeSlug", owner_id)
    values ('a2000000-0000-4000-8000-000000000001', 'Loja Pausa', 'teste-loja-pausa', 'a1000000-0000-4000-8000-000000000001');
insert into public.products (id, name, slug, price, type, owner_id, store_id)
    values ('a3000000-0000-4000-8000-000000000001', 'Produto Pausa', 'teste-produto-pausa', 10, 'physical',
            'a1000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001');
insert into public.flashes (author_id, content)
    values ('a1000000-0000-4000-8000-000000000001', 'flash de teste da pausa');

-- helpers: trocar de papel como anon ou como uma pessoa logada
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

-- ---------- 1) antes de pausar: todo mundo vê ----------
select pg_temp.as_anon();
select pg_temp.check('antes: anon vê o perfil', 1, (select count(*) from public.profiles where id = 'a1000000-0000-4000-8000-000000000001'));
select pg_temp.check('antes: anon vê a loja', 1, (select count(*) from public.stores where id = 'a2000000-0000-4000-8000-000000000001'));
select pg_temp.check('antes: anon vê o produto', 1, (select count(*) from public.products where id = 'a3000000-0000-4000-8000-000000000001'));
select pg_temp.check('antes: anon vê o flash', 1, (select count(*) from public.flashes where author_id = 'a1000000-0000-4000-8000-000000000001'));

-- ---------- 2) a dona pausa a própria conta ----------
select pg_temp.as_user('a1000000-0000-4000-8000-000000000001');
select pg_temp.check('dona: pausar devolve paused', 1, (select (set_account_paused(true) ->> 'paused')::boolean::int));
select pg_temp.check('dona: o próprio perfil continua visível', 1, (select count(*) from public.profiles where id = 'a1000000-0000-4000-8000-000000000001'));
select pg_temp.check('dona: a própria loja continua visível', 1, (select count(*) from public.stores where id = 'a2000000-0000-4000-8000-000000000001'));
select pg_temp.check('dona: o próprio produto continua visível', 1, (select count(*) from public.products where id = 'a3000000-0000-4000-8000-000000000001'));

-- ---------- 3) depois de pausar: some para os outros ----------
select pg_temp.as_anon();
select pg_temp.check('pausada: anon não vê o perfil', 0, (select count(*) from public.profiles where id = 'a1000000-0000-4000-8000-000000000001'));
select pg_temp.check('pausada: anon não vê a loja', 0, (select count(*) from public.stores where id = 'a2000000-0000-4000-8000-000000000001'));
select pg_temp.check('pausada: anon não vê o produto', 0, (select count(*) from public.products where id = 'a3000000-0000-4000-8000-000000000001'));
select pg_temp.check('pausada: anon não vê o flash', 0, (select count(*) from public.flashes where author_id = 'a1000000-0000-4000-8000-000000000001'));
select pg_temp.as_user('a1000000-0000-4000-8000-000000000002');
select pg_temp.check('pausada: outra pessoa logada não vê o perfil', 0, (select count(*) from public.profiles where id = 'a1000000-0000-4000-8000-000000000001'));
select pg_temp.check('pausada: outra pessoa logada não vê a loja', 0, (select count(*) from public.stores where id = 'a2000000-0000-4000-8000-000000000001'));
select pg_temp.check('pausada: outra pessoa logada não vê o produto', 0, (select count(*) from public.products where id = 'a3000000-0000-4000-8000-000000000001'));

-- a dona pausada continua logada e vê o próprio painel
select pg_temp.as_user('a1000000-0000-4000-8000-000000000001');
select pg_temp.check('pausada: a dona ainda vê o próprio perfil (my_profile)', 1, (select count(*) from public.my_profile));
select pg_temp.check('pausada: a dona ainda vê a própria loja', 1, (select count(*) from public.stores where id = 'a2000000-0000-4000-8000-000000000001'));
-- pausar de novo não muda nada e não erra
select pg_temp.check('pausada: pausar de novo é inofensivo', 1, (select (set_account_paused(true) ->> 'paused')::boolean::int));

-- ---------- 4) upload bloqueado enquanto pausada (regra já existente de authorize_upload) ----------
select pg_temp.check('pausada: authorize_upload recusa envio', 1, (
    select count(*) from (select 1) x
    where (public.authorize_upload('product-images', 'a1000000-0000-4000-8000-000000000001/x.jpg', 1000, 'image/jpeg', false) ->> 'ok')::boolean is not true
));

-- ---------- 5) despausar: volta tudo ----------
select pg_temp.check('dona: despausar devolve paused=false', 0, (select (set_account_paused(false) ->> 'paused')::boolean::int));
select pg_temp.as_anon();
select pg_temp.check('despausada: anon vê o perfil de novo', 1, (select count(*) from public.profiles where id = 'a1000000-0000-4000-8000-000000000001'));
select pg_temp.check('despausada: anon vê a loja de novo', 1, (select count(*) from public.stores where id = 'a2000000-0000-4000-8000-000000000001'));
select pg_temp.check('despausada: anon vê o produto de novo', 1, (select count(*) from public.products where id = 'a3000000-0000-4000-8000-000000000001'));
select pg_temp.check('despausada: anon vê o flash de novo', 1, (select count(*) from public.flashes where author_id = 'a1000000-0000-4000-8000-000000000001'));

-- ---------- 6) desativada pelo iUser (sem paused_at): a pessoa NÃO despausa sozinha ----------
select pg_temp.as_admin();
update public.profiles set is_active = false where id = 'a1000000-0000-4000-8000-000000000001';  -- simula o iUser desativando
select pg_temp.as_user('a1000000-0000-4000-8000-000000000001');
do $$
begin
    begin
        perform set_account_paused(false);
        raise exception 'FALHOU: despausou uma conta desativada pelo iUser';
    exception when others then
        if sqlerrm like 'FALHOU%' then raise; end if;
        if sqlstate <> '42501' then raise exception 'FALHOU: código inesperado %', sqlstate; end if;
        raise notice 'OK desativada: despausar é recusado (%)', sqlerrm;
    end;
end $$;

select pg_temp.as_admin();
rollback;
