-- iUser Conquistas, etapa 5 — motor de missões (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/missions_engine_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

-- pessoas: a = comprador e prestador de teste; b = dona de loja; c = convidada de a; d = motorista; e/f = motoristas de corridas
do $$ declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  d uuid := gen_random_uuid(); e uuid := gen_random_uuid(); f uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-m5-a@exemplo.test', jsonb_build_object('name', 'Pessoa M5', 'profileSlug', 'teste-m5a-' || left(a::text, 8)), now(), now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-m5-b@exemplo.test', jsonb_build_object('name', 'Loja M5', 'profileSlug', 'teste-m5b-' || left(b::text, 8)), now(), now()),
    (c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-m5-c@exemplo.test', jsonb_build_object('name', 'Convidada M5', 'profileSlug', 'teste-m5c-' || left(c::text, 8)), now(), now()),
    (d, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-m5-d@exemplo.test', jsonb_build_object('name', 'Motorista M5', 'profileSlug', 'teste-m5d-' || left(d::text, 8)), now(), now()),
    (e, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-m5-e@exemplo.test', jsonb_build_object('name', 'Motorista E M5', 'profileSlug', 'teste-m5e-' || left(e::text, 8)), now(), now()),
    (f, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-m5-f@exemplo.test', jsonb_build_object('name', 'Motorista F M5', 'profileSlug', 'teste-m5f-' || left(f::text, 8)), now(), now());
  create temp table _p on commit drop as select a as pessoa, b as loja_dona, c as convidada, d as motorista, e as mot_cancela, f as mot_limpo;
end $$;

-- 1) catálogo: 51 missões, 42 ativas, uma regra de pontos por missão ativa
do $$ begin
  insert into _ok values (1, 'catálogo com 51 missões, 42 ativas e 42 regras de pontos',
    (select count(*) from public.missions) = 51
    and (select count(*) from public.missions where active) = 42
    and (select count(*) from public.point_rules where event like 'mis\_%') = 42);
end $$;

-- 2) primeira compra paga concede C2 uma vez, com o XP da regra, e a 2ª avaliação não duplica
do $$ declare pe uuid; b uuid; n1 int; n2 int; begin
  select pessoa, loja_dona into pe, b from _p;
  insert into public.stores (owner_id, name, "storeSlug", is_active) values (b, 'Loja Teste M5', 'loja-teste-m5-' || left(b::text, 8), true);
  set local session_replication_role = replica;
  insert into public.orders (buyer_id, store_id, checkout_id, status, total_amount)
    values (pe, (select id from public.stores where owner_id = b), gen_random_uuid(), 'paid', 30);
  set local session_replication_role = origin;
  n1 := public._missions_evaluate(pe);
  n2 := public._missions_evaluate(pe);
  insert into _ok values (2, 'primeira compra concede C2 uma vez (25 XP de consumidor) e não duplica',
    n1 >= 1 and n2 = 0
    and exists (select 1 from public.mission_completions where profile_id = pe and code = 'C2' and period_key = 'uma-vez')
    and (select count(*) from public.profile_points_events where profile_id = pe and action = 'mis_c2') = 1
    and (select sum(points) from public.profile_points_events where profile_id = pe and action = 'mis_c2') = 25
    and (select track from public.profile_points_events where profile_id = pe and action = 'mis_c2') = 'consumidor');
end $$;

-- 3) a missão é permanente: estornar a compra não tira a conquista de C2
do $$ declare pe uuid; begin
  select pessoa into pe from _p;
  perform public._revoke_points(pe, 'purchase_completed', 'teste-m5-nao-existe', 'teste');
  insert into _ok values (3, 'C2 continua conquistada depois de qualquer estorno',
    exists (select 1 from public.mission_completions where profile_id = pe and code = 'C2'));
end $$;

-- 4) teto diário: 290 XP de missões repetíveis de motorista hoje; D10 (40 XP) não passa de 300
do $$ declare pe uuid; m int; begin
  select pessoa into pe from _p;
  set local session_replication_role = replica;
  insert into public.mission_completions (profile_id, code, period_key, track, xp, repeatable)
    values (pe, 'D3', 'teste-cap', 'motorista', 290, true);
  insert into public.driver_online_minutes (profile_id, day, minutes, last_at)
    values (pe, (now() at time zone 'America/Porto_Velho')::date, 240, now());
  set local session_replication_role = origin;
  m := public._missions_evaluate(pe);
  insert into _ok values (4, 'teto de 300 XP por trilha no dia impede D10 (290 + 40)',
    not exists (select 1 from public.mission_completions where profile_id = pe and code = 'D10'));
end $$;

-- 5) tempo online: a pessoa de motorista limpo com 240 minutos hoje ganha D10 (40 XP)
do $$ declare pm uuid; begin
  select mot_limpo into pm from _p;
  set local session_replication_role = replica;
  insert into public.driver_online_minutes (profile_id, day, minutes, last_at)
    values (pm, (now() at time zone 'America/Porto_Velho')::date, 240, now());
  set local session_replication_role = origin;
  perform public._missions_evaluate(pm);
  insert into _ok values (5, '240 minutos online no dia concedem D10 (40 XP de motorista)',
    exists (select 1 from public.mission_completions where profile_id = pm and code = 'D10' and track = 'motorista' and xp = 40));
end $$;

-- 6) D2 (10 corridas sem cancelar): quem cancelou uma como motorista não ganha; quem não cancelou ganha
do $$ declare pc uuid; pl uuid; mot uuid; begin
  select mot_cancela, mot_limpo into pc, pl from _p;
  set local session_replication_role = replica;
  for i in 1..10 loop
    insert into public.ride_requests (requester_id, driver_id, ride_type, origin_address, destination_address, status)
      values ((select pessoa from _p), pc, 'pessoa', 'A', 'B', 'completed');
    insert into public.ride_requests (requester_id, driver_id, ride_type, origin_address, destination_address, status)
      values ((select pessoa from _p), pl, 'pessoa', 'A', 'B', 'completed');
  end loop;
  insert into public.ride_requests (requester_id, driver_id, ride_type, origin_address, destination_address, status, cancelled_by)
    values ((select pessoa from _p), pc, 'pessoa', 'A', 'B', 'cancelled', 'driver');
  set local session_replication_role = origin;
  perform public._missions_evaluate(pc);
  perform public._missions_evaluate(pl);
  insert into _ok values (6, 'D2 bloqueado para quem cancelou como motorista e liberado para quem não cancelou',
    not exists (select 1 from public.mission_completions where profile_id = pc and code = 'D2')
    and exists (select 1 from public.mission_completions where profile_id = pl and code = 'D2'));
end $$;

-- 7) recrutador: convidada com compra paga conta como 1ª atividade; R1 concede ao recrutador (a pessoa de teste)
do $$ declare pe uuid; pc uuid; begin
  select pessoa, convidada into pe, pc from _p;
  set local session_replication_role = replica;
  update public.profiles set upline_id = pe where id = pc;
  insert into public.orders (buyer_id, store_id, checkout_id, status, total_amount)
    values (pc, (select id from public.stores where "storeSlug" like 'loja-teste-m5-%' limit 1), gen_random_uuid(), 'paid', 10);
  set local session_replication_role = origin;
  perform public._missions_evaluate(pe);
  insert into _ok values (7, 'convidada com atividade concede R1 ao recrutador (XP de recrutador)',
    exists (select 1 from public.mission_completions where profile_id = pe and code = 'R1' and track = 'recrutador'));
end $$;

-- 8) missões inativas nunca concedem; a pessoa sem nada não ganha nenhuma
do $$ declare pe uuid; begin
  select mot_limpo into pe from _p;
  perform public._missions_evaluate(pe);
  insert into _ok values (8, 'missões inativas não concedem (C1, C10, M7, M11, P5, P7, P9, D7, R6)',
    not exists (select 1 from public.mission_completions where code in ('C1','C10','M7','M11','P5','P7','P9','D7','R6')));
end $$;

-- 9) my_missions: 42 missões ativas para a própria pessoa; a missão conquistada aparece como concluída
do $$ declare pe uuid; j jsonb; c2 boolean; begin
  select pessoa into pe from _p;
  perform set_config('request.jwt.claims', json_build_object('sub', pe, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.my_missions();
  reset role;
  select (x->>'completed')::boolean into c2 from jsonb_array_elements(j->'missions') x where x->>'code' = 'C2';
  insert into _ok values (9, 'my_missions lista as 42 ativas e marca a conquistada',
    jsonb_array_length(j->'missions') = 42 and c2 = true and (j->>'dailyCap')::int = 300);
end $$;

-- 10) segurança: o app não lê a tabela de conquistas, não roda o motor e não vê o catálogo inativo
do $$ begin
  insert into _ok values (10, 'app não lê conquistas nem roda o motor direto',
    not has_table_privilege('authenticated', 'public.mission_completions', 'SELECT')
    and not has_table_privilege('anon', 'public.missions', 'SELECT')
    and not has_function_privilege('authenticated', 'public._missions_evaluate(uuid)', 'EXECUTE')
    and not has_function_privilege('anon', 'public._missions_evaluate_batch(integer)', 'EXECUTE')
    and has_function_privilege('authenticated', 'public.check_my_missions()', 'EXECUTE'));
end $$;

-- 11) agendamento de 15 minutos ativo
do $$ begin
  insert into _ok values (11, 'agendamento missions-evaluate a cada 15 minutos',
    exists (select 1 from cron.job where jobname = 'missions-evaluate' and schedule = '*/15 * * * *'));
end $$;

select n, nome, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
