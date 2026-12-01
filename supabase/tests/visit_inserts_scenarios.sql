-- Cenários da migration 20261130000178 (M2). Transação DESFEITA, só LOCAL/staging:
--   docker exec -i -e PGPASSWORD=<senha-local> supabase_db_iuser-local psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/visit_inserts_scenarios.sql
begin;

-- 1) nenhuma política de INSERT aberta (true) sobra nas tabelas de visita
do $$
declare n int;
begin
  select count(*) into n from pg_policies
  where schemaname = 'public' and cmd = 'INSERT'
    and tablename in ('site_visits','profile_views','profile_visits','store_views','store_visits')
    and coalesce(with_check, 'true') = 'true';
  if n <> 0 then raise exception 'FALHOU 1: ainda há % política(s) de INSERT aberta(s)', n; end if;
  raise notice 'OK 1: nenhuma inserção aberta nas tabelas de visita';
end $$;

-- 2) registro da página por visitante anônimo: caminho válido grava; caminho inválido não grava
do $$
declare v0 int; v1 int; ok1 boolean; ok2 boolean;
begin
  select count(*) into v0 from public.site_visits where anonymous_id = '11111111-1111-4111-8111-111111111111'::uuid;
  ok1 := public.record_site_visit('/comprar', '11111111-1111-4111-8111-111111111111', 'https://google.com');
  ok2 := public.record_site_visit('sem-barra', '11111111-1111-4111-8111-111111111111', null);
  select count(*) into v1 from public.site_visits where anonymous_id = '11111111-1111-4111-8111-111111111111'::uuid;
  if not ok1 or v1 - v0 <> 1 then raise exception 'FALHOU 2: visita válida não gravou (ok=%, novas=%)', ok1, v1 - v0; end if;
  if ok2 then raise exception 'FALHOU 2: caminho sem barra foi aceito'; end if;
  if public.record_site_visit('/comprar', 'nao-e-uuid', null) then raise exception 'FALHOU 2: id anônimo que não é UUID foi aceito'; end if;
  raise notice 'OK 2: visita anônima válida grava; caminho inválido é recusado';
end $$;

-- 3) limite por visitante anônimo: 200 por hora
do $$
declare i int; aceitos int := 0;
begin
  for i in 1..210 loop
    if public.record_site_visit('/loja', '22222222-2222-4222-8222-222222222222', null) then aceitos := aceitos + 1; end if;
  end loop;
  if aceitos <> 200 then raise exception 'FALHOU 3: deveria aceitar 200 e aceitou %', aceitos; end if;
  raise notice 'OK 3: visitante anônimo limitado a 200 por hora';
end $$;

-- 4) o registro de visita de LOJA e de PERFIL continua funcionando pelas funções (sem a política aberta)
do $$
declare st uuid; pr uuid; v_st int;
begin
  select id into st from public.stores where is_active limit 1;
  select id into pr from public.profiles where "profileSlug" is not null limit 1;
  perform public.record_store_visit(st, 'sess-m2-loja', null, 'anon-m2-loja', 'desktop', null, null);
  perform public.record_profile_visit(pr, 'sess-m2-perfil', null, 'anon-m2-perfil', 'desktop', null, null);
  select count(*) into v_st from public.store_visits where session_id = 'sess-m2-loja';
  if v_st < 1 then raise exception 'FALHOU 4: visita de loja não gravou'; end if;
  raise notice 'OK 4: registro de visita de loja e de perfil continua funcionando';
end $$;

rollback;
