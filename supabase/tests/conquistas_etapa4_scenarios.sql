-- iUser Conquistas, etapa 4 — graduação pelo XP do Recrutador (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/conquistas_etapa4_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

do $$ declare a uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e4-r@exemplo.test', jsonb_build_object('name', 'Recrutadora E4', 'profileSlug', 'teste-e4-' || left(a::text, 8)), now(), now());
  create temp table _p on commit drop as select a as recrutador;
end $$;

-- 1) 17 indicados ativos (3.400 XP) → Ouro (3.000), ainda não Platina
do $$ declare r uuid; i int; begin
  select recrutador into r from _p;
  for i in 1..17 loop perform public._award_points(r, 'invite_signup', 'teste-e4-i-' || i); end loop;
  insert into _ok values (1, '3.400 XP sobe para Ouro, não Platina',
    public._recruiter_xp(r) = 3400
    and (select name from public.network_levels where id = public._effective_level_id(r)) = 'Ouro');
end $$;

-- 2) o 18º indicado (3.600 XP) → Platina
do $$ declare r uuid; begin
  select recrutador into r from _p;
  perform public._award_points(r, 'invite_signup', 'teste-e4-i-18');
  insert into _ok values (2, '18 indicados ativos (3.600 XP) → Platina',
    (select name from public.network_levels where id = public._effective_level_id(r)) = 'Platina');
end $$;

-- 3) Platina paga 65% de comissão
do $$ declare r uuid; bp int; begin
  select recrutador into r from _p;
  select commission_prepaid_bp into bp from public.network_levels where id = public._effective_level_id(r);
  insert into _ok values (3, 'Platina = 65% de comissão', bp = 6500);
end $$;

-- 4) estornar um indicado (volta a 3.400 XP) NÃO derruba a graduação (nunca desce)
do $$ declare r uuid; begin
  select recrutador into r from _p;
  perform public._revoke_points(r, 'invite_signup', 'teste-e4-i-18', 'teste');
  insert into _ok values (4, 'a graduação nunca desce ao estornar',
    (select name from public.network_levels where id = public._effective_level_id(r)) = 'Platina');
end $$;

-- 5) já chegou à Platina e não desce: o próximo é Diamante (7.000 - 3.400 = 3.600 XP)
do $$ declare r uuid; j jsonb; begin
  select recrutador into r from _p;
  j := public.track_rank_info(r, 'recrutador');
  insert into _ok values (5, 'próximo nível e XP que falta',
    j->>'kind' = 'graduacao' and j->>'name' = 'Platina' and j->>'next_name' = 'Diamante' and (j->>'xp_to_next')::int = 3600);
end $$;

-- 6) graduação de um usuário novo sem XP é Bronze (a entrada da escada única)
do $$ declare u uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-e4-novo@exemplo.test', jsonb_build_object('name', 'Novo E4', 'profileSlug', 'teste-e4n-' || left(u::text, 8)), now(), now());
  insert into _ok values (6, 'sem XP é Bronze',
    (select name from public.network_levels where id = public._effective_level_id(u)) = 'Bronze');
end $$;

-- 7) o app não lê o XP de outra pessoa pela função nova (só o dono da conta, via get_my_points)
do $$ begin
  insert into _ok values (7, 'app não chama _recruiter_xp nem track_rank_info',
    not has_function_privilege('authenticated', 'public._recruiter_xp(uuid)', 'EXECUTE')
    and not has_function_privilege('authenticated', 'public.track_rank_info(uuid,text)', 'EXECUTE'));
end $$;

select n, nome, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
