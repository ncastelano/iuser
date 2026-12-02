-- iUser Conquistas, etapa 3 — patentes por trilha, Platina e bordas por patente (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/conquistas_etapa3_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

do $$ declare a uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e3-a@exemplo.test', jsonb_build_object('name', 'Pessoa E3', 'profileSlug', 'teste-e3-' || left(a::text, 8)), now(), now());
  create temp table _p on commit drop as select a as pessoa;
end $$;

-- 1) patente começa em Bronze (0 XP) na trilha Comerciante
do $$ declare pe uuid; r jsonb; begin
  select pessoa into pe from _p;
  r := public.track_rank_info(pe, 'comerciante');
  insert into _ok values (1, 'começa em Bronze', r->>'name' = 'Bronze' and r->>'next_name' = 'Prata' and (r->>'next_min_xp')::int = 500);
end $$;

-- 2) XP sobe a patente: 500 XP → Prata (faixas únicas de 02/12/2026); faltam 1.000 para Ouro
do $$ declare pe uuid; r jsonb; begin
  select pessoa into pe from _p;
  insert into public.profile_track_points (profile_id, track, total) values (pe, 'comerciante', 500)
  on conflict (profile_id, track) do update set total = 500;
  r := public.track_rank_info(pe, 'comerciante');
  insert into _ok values (2, '500 XP vira Prata e mostra a próxima', r->>'name' = 'Prata' and r->>'next_name' = 'Ouro' and (r->>'xp_to_next')::int = 1000);
end $$;

-- 3) trilha Recrutador: a patente é a própria graduação (pelo nível efetivo da pessoa)
do $$ declare pe uuid; r jsonb; begin
  select pessoa into pe from _p;
  r := public.track_rank_info(pe, 'recrutador');
  insert into _ok values (3, 'recrutador usa a graduação (e mostra o próximo nível)', r->>'kind' = 'graduacao' and r->>'name' = 'Inicial' and r->>'next_name' = 'Bronze');
end $$;

-- 4) _rank_reached: XP e graduação
do $$ declare pe uuid; begin
  select pessoa into pe from _p;
  insert into _ok values (4, '_rank_reached por XP',
    public._rank_reached(pe, 'comerciante', 'prata') and not public._rank_reached(pe, 'comerciante', 'ouro')
    and public._rank_reached(pe, 'comerciante', 'bronze') and not public._rank_reached(pe, 'consumidor', 'prata'));
  insert into _ok values (5, '_rank_reached recrutador pela graduação',
    public._rank_reached(pe, 'recrutador', 'Inicial') and not public._rank_reached(pe, 'recrutador', 'Bronze'));
end $$;

-- 6) Platina entra desligada; a escada ativa segue em ordem e Diamante ficou logo depois
do $$ begin
  insert into _ok values (6, 'Platina ligada (decisão da E4) e Diamante depois de Ouro',
    (select is_active from public.network_levels where name = 'Platina') = true
    and (select level_order from public.network_levels where name = 'Diamante') = (select level_order from public.network_levels where name = 'Platina') + 1);
end $$;

-- 7) borda por patente: bloqueia até a patente, libera depois (uma borda de teste, copiada de uma existente)
do $$ declare pe uuid; b uuid; motivo text; begin
  select pessoa into pe from _p;
  insert into public.avatar_borders (slug, name, colors, grant_mode, sort_order, is_active, required_track, required_rank)
  values ('teste-e3-patente', 'Teste E3', '{}', 'claim', 999, true, 'comerciante', 'ouro') returning id into b;
  motivo := public._avatar_border_block_reason(pe, b);
  update public.profile_track_points set total = 1600 where profile_id = pe and track = 'comerciante';
  insert into _ok values (7, 'borda por patente: bloqueia e libera', motivo like 'Chegue à patente ouro%' and public._avatar_border_block_reason(pe, b) is null);
  delete from public.user_avatar_borders where border_id = b;
  delete from public.avatar_borders where id = b;
end $$;

-- 8) a regra de par: patente sem trilha (ou o contrário) é recusada
do $$ declare ok boolean := false; begin
  begin
    insert into public.avatar_borders (slug, name, colors, grant_mode, sort_order, is_active, required_rank)
    values ('teste-e3-par', 'Teste par', '{}', 'claim', 998, true, 'ouro');
  exception when check_violation then ok := true; end;
  insert into _ok values (8, 'patente exige a trilha junto', ok);
end $$;

-- 9) "Minha pontuação" traz a patente de cada trilha (como a própria pessoa)
do $$ declare pe uuid; j jsonb; begin
  select pessoa into pe from _p;
  perform set_config('request.jwt.claims', json_build_object('sub', pe, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.get_my_points();
  reset role;
  insert into _ok values (9, 'get_my_points traz a patente por trilha',
    (select (t->'rank'->>'name') from jsonb_array_elements(j->'tracks') t where t->>'code' = 'comerciante') = 'Ouro');
end $$;

-- 10) o app NÃO consegue ler a patente de outra pessoa pela função
do $$ begin
  insert into _ok values (10, 'app não chama track_rank_info',
    not has_function_privilege('authenticated', 'public.track_rank_info(uuid,text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.track_rank_info(uuid,text)', 'EXECUTE')
    and not has_table_privilege('authenticated', 'public.track_ranks', 'SELECT'));
end $$;

select n, nome, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
