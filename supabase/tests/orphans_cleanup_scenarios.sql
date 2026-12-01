-- Cenários da migration 20261130000181 (saneamento de órfãos). Transação DESFEITA, só LOCAL/staging:
--   docker exec -i -e PGPASSWORD=<senha-local> supabase_db_iuser-local psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/orphans_cleanup_scenarios.sql
begin;

-- 1) nenhum órfão em nenhuma das três relações
do $$ declare n bigint; begin
  select count(*) into n from public.follows f where not exists (select 1 from public.profiles p where p.id = f.following_id);
  if n <> 0 then raise exception 'FALHOU 1a: % seguimento(s) órfão(s)', n; end if;
  select count(*) into n from public.product_reviews r where r.order_id is not null and not exists (select 1 from public.orders o where o.id = r.order_id);
  if n <> 0 then raise exception 'FALHOU 1b: % avaliação(ões) órfã(s)', n; end if;
  select count(*) into n from public.delivery_proofs d where d.order_id is not null and not exists (select 1 from public.orders o where o.id = d.order_id);
  if n <> 0 then raise exception 'FALHOU 1c: % prova(s) órfã(s)', n; end if;
  raise notice 'OK 1: zero órfãos nas três relações';
end $$;

-- 2) as três chaves existem e estão validadas, com as regras de exclusão certas
do $$ begin
  if not exists (select 1 from pg_constraint where conname='follows_following_id_fkey' and convalidated and confdeltype='c') then raise exception 'FALHOU 2a'; end if;
  if not exists (select 1 from pg_constraint where conname='product_reviews_order_id_fkey' and convalidated and confdeltype='n') then raise exception 'FALHOU 2b'; end if;
  if not exists (select 1 from pg_constraint where conname='delivery_proofs_order_id_fkey' and convalidated and confdeltype='n') then raise exception 'FALHOU 2c'; end if;
  raise notice 'OK 2: chaves validadas (follows CASCADE; avaliação e prova SET NULL)';
end $$;

-- 3) a prova de entrega continua existindo para todas as corridas (nunca apagada)
do $$ declare n_backup bigint; n_now bigint; begin
  select count(*) into n_backup from saneamento.proofs_order_20261201;
  select count(*) into n_now from public.delivery_proofs d where d.order_id is null;
  if n_now < n_backup then raise exception 'FALHOU 3: provas sumiram (%)', n_backup - n_now; end if;
  raise notice 'OK 3: nenhuma prova apagada (% com pedido zerado, em backup: %)', n_now, n_backup;
end $$;

-- 4) o schema de backup não é exposto à API
do $$ begin
  if has_schema_privilege('anon', 'saneamento', 'USAGE') or has_schema_privilege('authenticated', 'saneamento', 'USAGE') then
    raise exception 'FALHOU 4: schema saneamento acessível pela API';
  end if;
  raise notice 'OK 4: backups fora da API';
end $$;

rollback;
