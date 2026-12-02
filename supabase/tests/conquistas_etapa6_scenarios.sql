-- iUser Conquistas, etapa 6 — medalhas, títulos e placas (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/conquistas_etapa6_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

do $$ declare a uuid := gen_random_uuid(); adm uuid := public.get_default_upline_id(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e6-a@exemplo.test', jsonb_build_object('name', 'Pessoa E6', 'profileSlug', 'teste-e6-' || left(a::text, 8)), now(), now());
  create temp table _p on commit drop as select a as pessoa, adm as admin;
end $$;

-- 1) 1ª compra (atividade real) concede a medalha "primeira-compra"
do $$ declare pe uuid; begin
  select pessoa into pe from _p;
  perform public._award_points(pe, 'purchase_completed', 'teste-e6-compra-1');
  insert into _ok values (1, 'primeira compra concede a medalha',
    exists (select 1 from public.profile_achievements where profile_id = pe and code = 'primeira-compra' and source = 'rule'));
end $$;

-- 2) estornar a compra NÃO tira a medalha (conquista permanente)
do $$ declare pe uuid; begin
  select pessoa into pe from _p;
  perform public._revoke_points(pe, 'purchase_completed', 'teste-e6-compra-1', 'teste');
  insert into _ok values (2, 'estorno não tira a medalha',
    exists (select 1 from public.profile_achievements where profile_id = pe and code = 'primeira-compra'));
end $$;

-- 3) título por XP da trilha: 500 XP de Comerciante concede "Vendedor Prata" (faixas de 02/12/2026); 20 não
do $$ declare pe uuid; begin
  select pessoa into pe from _p;
  perform public._award_points(pe, 'sale_completed', 'teste-e6-venda-1');   -- 20 XP de Comerciante (ainda não chega a 500)
  insert into _ok values (3, 'XP abaixo do mínimo não concede título',
    not exists (select 1 from public.profile_achievements where profile_id = pe and code = 'vendedor-prata'));
  insert into public.profile_track_points (profile_id, track, total) values (pe, 'comerciante', 500)
  on conflict (profile_id, track) do update set total = 500;
  perform public._check_achievements(pe);
  insert into _ok values (4, '500 XP de Comerciante concede Vendedor Prata',
    exists (select 1 from public.profile_achievements where profile_id = pe and code = 'vendedor-prata'));
end $$;

-- 4) a pessoa escolhe o título exibido; não dá para escolher um que não tem
do $$ declare pe uuid; ok_bad boolean := false; begin
  select pessoa into pe from _p;
  perform set_config('request.jwt.claims', json_build_object('sub', pe, 'role', 'authenticated')::text, true);
  set local role authenticated;
  perform public.equip_title('vendedor-prata');
  begin perform public.equip_title('embaixador'); exception when insufficient_privilege then ok_bad := true; end;
  reset role;
  insert into _ok values (5, 'escolhe título que tem; não escolhe o que não tem',
    ok_bad and (select code from public.profile_title_equipped where profile_id = pe) = 'vendedor-prata');
end $$;

-- 5) vitrine pública mostra o título e as medalhas, sem data de envio
do $$ declare pe uuid; j jsonb; begin
  select pessoa into pe from _p;
  select public.get_profile_achievements(p."profileSlug") into j from public.profiles p where p.id = pe;
  insert into _ok values (6, 'vitrine pública: título escolhido e conquistas',
    j->>'equipped' = 'vendedor-prata' and jsonb_array_length(j->'items') >= 2 and not (j::text like '%shipped%'));
end $$;

-- 6) conquista manual (Embaixador): só o administrador concede; a placa física só é marcada como enviada uma vez
do $$ declare pe uuid; adm uuid; cfg text; begin
  select pessoa, admin into pe, adm from _p;
  perform public.admin_grant_achievement(adm, pe, 'embaixador');
  perform public.admin_grant_achievement(adm, pe, 'placa-diamante-comerciante');
  update public.profile_track_points set total = 4000 where profile_id = pe and track = 'comerciante';
  perform public._check_achievements(pe);
  perform public.admin_ship_plate(adm, pe, 'placa-diamante-comerciante');
  begin perform public.admin_ship_plate(adm, pe, 'placa-diamante-comerciante'); cfg := 'segundo envio aceito';
  exception when others then cfg := 'recusado'; end;
  insert into _ok values (7, 'embaixador manual; placa enviada uma vez só',
    exists (select 1 from public.profile_achievements where profile_id = pe and code = 'embaixador' and source = 'admin')
    and cfg = 'recusado'
    and (select shipped_at is not null from public.profile_achievements where profile_id = pe and code = 'placa-diamante-comerciante'));
end $$;

-- 7) o app não concede nada: sem permissão de escrita nas tabelas nem nas funções de admin
do $$ begin
  insert into _ok values (8, 'app não escreve nem concede conquistas',
    not has_table_privilege('authenticated', 'public.profile_achievements', 'INSERT')
    and not has_function_privilege('authenticated', 'public.admin_grant_achievement(uuid,uuid,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.admin_ship_plate(uuid,uuid,text)', 'EXECUTE')
    and has_function_privilege('anon', 'public.get_profile_achievements(text)', 'EXECUTE'));
end $$;

select n, nome, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
