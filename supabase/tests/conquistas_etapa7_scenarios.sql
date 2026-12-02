-- iUser Conquistas, etapa 7 — temporadas e rankings (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/conquistas_etapa7_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

do $$ declare a uuid := gen_random_uuid(); adm uuid := public.get_default_upline_id(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e7-a@exemplo.test', jsonb_build_object('name', 'Vendedora E7', 'profileSlug', 'teste-e7-' || left(a::text, 8)), now(), now());
  create temp table _p on commit drop as select a as pessoa, adm as admin, public._active_season_id() as temporada1;
end $$;

-- 1) atividade nova entra no ranking da temporada ativa E no XP permanente
do $$ declare pe uuid; t1 uuid; before_perm int; begin
  select pessoa, temporada1 into pe, t1 from _p;
  before_perm := COALESCE((select total from public.profile_track_points where profile_id = pe and track = 'comerciante'), 0);
  perform public._award_points(pe, 'sale_completed', 'teste-e7-venda-1');
  insert into _ok values (1, 'venda entra na temporada e no XP permanente',
    COALESCE((select total from public.season_track_points where season_id = t1 and profile_id = pe and track = 'comerciante'), 0) = 20
    and COALESCE((select total from public.profile_track_points where profile_id = pe and track = 'comerciante'), 0) = before_perm + 20);
end $$;

-- 2) o ranking público da temporada mostra a pessoa (nome, @ e posição)
do $$ declare pe uuid; r jsonb; begin
  select pessoa into pe from _p;
  r := public.get_season_ranking('comerciante', 50);
  insert into _ok values (2, 'ranking da temporada mostra a pessoa',
    exists (select 1 from jsonb_array_elements(r) x where x->>'name' = 'Vendedora E7' and (x->>'rank')::int >= 1));
end $$;

-- 3) fechar a temporada: guarda o ranking, abre a próxima e NÃO mexe no XP permanente
do $$ declare pe uuid; t1 uuid; perm0 int; perm1 int; nova uuid; begin
  select pessoa, temporada1 into pe, t1 from _p;
  perm0 := COALESCE((select total from public.profile_track_points where profile_id = pe and track = 'comerciante'), 0);
  perform public._season_close(t1);
  perm1 := COALESCE((select total from public.profile_track_points where profile_id = pe and track = 'comerciante'), 0);
  select id into nova from public.seasons where status = 'active';
  insert into _ok values (3, 'fechar guarda o ranking, abre a próxima e não mexe no XP permanente',
    exists (select 1 from public.season_results where season_id = t1 and track = 'comerciante' and profile_id = pe and rank = 1)
    and (select status from public.seasons where id = t1) = 'closed'
    and nova is not null and nova <> t1
    and perm0 = perm1);
  update _p set temporada1 = nova;
end $$;

-- 4) estornar uma venda da temporada FECHADA não mexe no ranking da temporada nova
do $$ declare pe uuid; t1 uuid; nova uuid; antes int; depois int; begin
  select pessoa, temporada1 into pe, nova from _p;
  select id into t1 from public.seasons where status = 'closed' order by number desc limit 1;
  antes := COALESCE((select total from public.season_track_points where season_id = nova and profile_id = pe and track = 'comerciante'), 0);
  perform public._revoke_points(pe, 'sale_completed', 'teste-e7-venda-1', 'teste');
  depois := COALESCE((select total from public.season_track_points where season_id = nova and profile_id = pe and track = 'comerciante'), 0);
  insert into _ok values (4, 'estorno herda a temporada do lançamento original',
    antes = depois and COALESCE((select total from public.season_track_points where season_id = t1 and profile_id = pe and track = 'comerciante'), 0) = 0);
end $$;

-- 5) o job só fecha a temporada vencida (ainda não está vencida: não fecha)
do $$ begin
  insert into _ok values (5, 'job não fecha temporada que ainda não venceu', public.season_roll() = false);
end $$;

-- 6) duração: só entre 7 e 120 dias
do $$ declare adm uuid; ok_bad boolean := false; begin
  select admin into adm from _p;
  begin perform public.admin_season_length(adm, 5); exception when sqlstate '22023' then ok_bad := true; end;
  perform public.admin_season_length(adm, 45);
  insert into _ok values (6, 'duração entre 7 e 120 dias (5 recusado; 45 aceito)',
    ok_bad and (select length_days from public.season_settings where id = 1) = 45);
  perform public.admin_season_length(adm, 30);
end $$;

-- 7) o app não escreve no ranking nem chama as funções de administrador
do $$ begin
  insert into _ok values (7, 'app não escreve o ranking nem chama o administrador',
    not has_table_privilege('authenticated', 'public.season_track_points', 'INSERT')
    and not has_table_privilege('anon', 'public.season_results', 'SELECT')
    and not has_function_privilege('authenticated', 'public.admin_season_restart(uuid)', 'EXECUTE')
    and has_function_privilege('anon', 'public.get_season_ranking(text,integer)', 'EXECUTE'));
end $$;

select n, nome, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
