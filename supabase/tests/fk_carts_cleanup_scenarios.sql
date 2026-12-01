-- Cenários do ajuste da migration 20261130000180 (carrinhos órfãos) e da ...184 (sem chave em order_items). Transação DESFEITA, só LOCAL.
--   docker exec -i -e PGPASSWORD=<senha-local> supabase_db_iuser-local psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/fk_carts_cleanup_scenarios.sql
begin;
create schema if not exists saneamento;
-- 1) a limpeza de carrinhos órfãos apaga só os órfãos, guarda cópia e deixa a chave válida
alter table public.carts drop constraint if exists carts_product_id_fkey;
do $$
declare v_p uuid; v_profile uuid; n_before int; n_after int; n_bkp int;
begin
  select id into v_profile from public.profiles limit 1;
  select count(*) into n_before from public.carts;
  -- dois carrinhos órfãos (produto inexistente) e um válido
  insert into public.carts (user_id, store_slug, product_id, product_data, quantity, store_data) values (v_profile,'loja-teste',gen_random_uuid(),'{}'::jsonb,1,'{}'::jsonb), (v_profile,'loja-teste',gen_random_uuid(),'{}'::jsonb,1,'{}'::jsonb);
  select id into v_p from public.products limit 1;
  if v_p is not null then insert into public.carts (user_id, store_slug, product_id, product_data, quantity, store_data) values (v_profile,'loja-teste',v_p,'{}'::jsonb,1,'{}'::jsonb); end if;
  create table saneamento.carts_orfaos_teste as
    select c.* from public.carts c where c.product_id is not null and not exists (select 1 from public.products p where p.id = c.product_id);
  select count(*) into n_bkp from saneamento.carts_orfaos_teste;
  if n_bkp <> 2 then raise exception 'FALHOU 1a: cópia deveria ter 2 órfãos, tem %', n_bkp; end if;
  delete from public.carts c where c.product_id is not null and not exists (select 1 from public.products p where p.id = c.product_id);
  select count(*) into n_after from public.carts c where c.product_id is not null and not exists (select 1 from public.products p where p.id = c.product_id);
  if n_after <> 0 then raise exception 'FALHOU 1b: sobraram % órfãos', n_after; end if;
  if v_p is not null and not exists (select 1 from public.carts where product_id = v_p) then raise exception 'FALHOU 1c: carrinho válido sumiu'; end if;
  raise notice 'OK 1: só os órfãos saem (2), cópia guardada, carrinho válido preservado';
end $$;
alter table public.carts add constraint carts_product_id_fkey foreign key (product_id) references public.products(id) on delete cascade;
-- 2) a chave de order_items NÃO existe depois da ...184
do $$ begin
  alter table public.order_items drop constraint if exists order_items_product_id_fkey;
  if exists (select 1 from pg_constraint where conrelid='public.order_items'::regclass and conname='order_items_product_id_fkey') then raise exception 'FALHOU 2'; end if;
  raise notice 'OK 2: order_items sem chave (histórico preservado)';
end $$;
rollback;
