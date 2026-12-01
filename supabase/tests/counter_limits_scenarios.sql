-- Cenários da migration 20261130000176 (limite dos contadores de loja e perfil). Transação DESFEITA, só LOCAL/staging:
--   docker exec -i -e PGPASSWORD=<senha-local> supabase_db_iuser-local psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 < supabase/tests/counter_limits_scenarios.sql
begin;

create temp table t_s as select id, view_count, share_count, owner_id from public.stores where is_active and owner_id is not null limit 1;
create temp table t_p as select id, view_count, share_count from public.profiles where "profileSlug" is not null limit 1;
grant select, update on t_s, t_p to anon, authenticated;

-- 1) visitante sem login: cada chamada conta no máximo até o teto da hora (200); aqui chamamos 5 e conferimos que contou 5
do $$
declare v0 int; v1 int;
begin
  select view_count into v0 from t_s;
  for i in 1..5 loop
    perform public.increment_store_view((select id from t_s));
  end loop;
  select view_count into v1 from public.stores where id = (select id from t_s);
  if v1 - v0 <> 5 then raise exception 'FALHOU 1: visitante anônimo deveria contar 5 e contou %', v1 - v0; end if;
  raise notice 'OK 1: visitante anônimo conta até o teto por hora';
end $$;

-- 2) pessoa logada: a mesma pessoa, no mesmo dia, conta UMA vez (mesmo chamando várias)
select set_config('request.jwt.claims', json_build_object('sub', (select owner_id from t_s), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v0 int; v1 int;
begin
  select view_count into v0 from public.stores where id = (select id from t_s);
  perform public.increment_store_view((select id from t_s));
  perform public.increment_store_view((select id from t_s));
  perform public.increment_store_view((select id from t_s));
  select view_count into v1 from public.stores where id = (select id from t_s);
  if v1 - v0 <> 1 then raise exception 'FALHOU 2: mesma pessoa no mesmo dia deveria contar 1 e contou %', v1 - v0; end if;
  raise notice 'OK 2: mesma pessoa logada conta 1 vez por dia';
end $$;
reset role;

-- 3) compartilhamento: anônimo não conta; logado conta uma vez por item
-- (limpa a sessão do passo 2: sem isso o teste ainda estaria logado)
select set_config('request.jwt.claims', '', true);
do $$
declare v0 int; v1 int;
begin
  select share_count into v0 from public.stores where id = (select id from t_s);
  perform public.increment_store_share_count((select id from t_s));
  select share_count into v1 from public.stores where id = (select id from t_s);
  if v1 - v0 <> 0 then raise exception 'FALHOU 3a: compartilhamento anônimo não deveria contar, contou %', v1 - v0; end if;
  raise notice 'OK 3a: compartilhamento anônimo não conta';
end $$;

select set_config('request.jwt.claims', json_build_object('sub', (select owner_id from t_s), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v0 int; v1 int;
begin
  select share_count into v0 from public.stores where id = (select id from t_s);
  perform public.increment_store_share_count((select id from t_s));
  perform public.increment_store_share_count((select id from t_s));
  select share_count into v1 from public.stores where id = (select id from t_s);
  if v1 - v0 <> 1 then raise exception 'FALHOU 3b: logado deveria contar 1 compartilhamento e contou %', v1 - v0; end if;
  raise notice 'OK 3b: logado conta 1 compartilhamento por item';
end $$;
reset role;

-- 4) perfil: visualização pelo mesmo caminho (logado, uma vez por dia)
select set_config('request.jwt.claims', json_build_object('sub', (select id from t_p), 'role', 'authenticated')::text, true);
set local role authenticated;
do $$
declare v0 int; v1 int;
begin
  select view_count into v0 from public.profiles where id = (select id from t_p);
  perform public.increment_profile_view_count((select id from t_p));
  perform public.increment_profile_view_count((select id from t_p));
  select view_count into v1 from public.profiles where id = (select id from t_p);
  if v1 - v0 > 1 then raise exception 'FALHOU 4: perfil contou % no mesmo dia', v1 - v0; end if;
  raise notice 'OK 4: perfil conta no máximo 1 vez por dia para a mesma pessoa';
end $$;
reset role;

-- 5) a função de registro de visitas (record_store_visit) ainda existe e continua chamável pelo app
do $$ begin
  if not exists (select 1 from pg_proc where proname = 'record_store_visit') then raise exception 'FALHOU 5: record_store_visit sumiu'; end if;
  raise notice 'OK 5: registro de visitas continua no lugar';
end $$;

rollback;
