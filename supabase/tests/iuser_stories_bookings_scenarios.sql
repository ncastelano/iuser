-- Cenários dos agendamentos nas histórias (passo 2). Transação desfeita no fim (só LOCAL/staging).
-- Rodar: docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/iuser_stories_bookings_scenarios.sql
begin;

do $$
declare
    v_customer uuid; v_provider uuid; v_store uuid; v_owner uuid; v_n int; v_appt uuid; v_r jsonb;
    v_appt_store uuid; v_appt_person uuid;
begin
    select id into v_customer from public.profiles where is_active and not coalesce(is_blocked,false) and "profileSlug" is not null order by created_at limit 1;
    select id into v_provider from public.profiles where is_active and not coalesce(is_blocked,false) and id <> v_customer order by created_at limit 1;
    select id, owner_id into v_store, v_owner from public.stores where is_active and not coalesce(is_private,false) order by created_at limit 1;
    if v_customer is null or v_provider is null or v_store is null then raise exception 'sem dados de teste'; end if;
    delete from public.driver_postpaid_charges where driver_id in (v_customer, v_provider);

    -- 9. loja com agendamentos NÃO públicos: não vira história
    update public.stores set story_bookings_public = false where id = v_store;
    insert into public.appointments (store_id, store_name, customer_id, customer_slug, owner_id, owner_slug, date, time, duration_minutes, service_name, status, direction, service_type)
    values (v_store, 'Loja teste', v_customer, 'cliente-teste', v_owner, 'dona-teste', current_date + 400, '09:00', 30, 'Corte A', 'confirmed', 'incoming', 'service')
    returning id into v_appt_store;
    select count(*) into v_n from public.iuser_stories where ref_id = v_appt_store;
    if v_n <> 0 then raise exception 'loja privada não deveria gerar história, veio %', v_n; end if;

    -- a loja liga agendamentos públicos: o próximo agendamento vira história
    perform set_config('request.jwt.claims', json_build_object('sub', v_owner)::text, true);
    v_r := public.store_set_bookings_public(v_store, true);
    if not (v_r->>'ok')::boolean then raise exception 'ligar falhou: %', v_r; end if;
    perform set_config('request.jwt.claims', '', true);
    insert into public.appointments (store_id, store_name, customer_id, customer_slug, owner_id, owner_slug, date, time, duration_minutes, service_name, status, direction, service_type)
    values (v_store, 'Loja teste', v_customer, 'cliente-teste', v_owner, 'dona-teste', current_date + 400, '11:00', 30, 'Corte B', 'confirmed', 'incoming', 'service')
    returning id into v_appt;
    select count(*) into v_n from public.iuser_stories where kind = 'agendamento_loja' and ref_id = v_appt;
    if v_n <> 1 then raise exception 'agendamento_loja: esperava 1, veio %', v_n; end if;

    -- cancelado: a história sai
    update public.appointments set status = 'cancelled' where id = v_appt;
    select count(*) into v_n from public.iuser_stories where ref_id = v_appt;
    if v_n <> 0 then raise exception 'cancelado deveria tirar a história, veio %', v_n; end if;

    -- estranho não liga a configuração da loja
    perform set_config('request.jwt.claims', json_build_object('sub', v_provider)::text, true);
    v_r := public.store_set_bookings_public(v_store, false);
    if (v_r->>'error') <> 'not_owner' then raise exception 'estranho mexeu na configuração da loja: %', v_r; end if;
    perform set_config('request.jwt.claims', '', true);

    -- 10. pessoa no padrão ('ask'): não publica sozinho; cria a pergunta e avisa
    update public.profiles set story_bookings_mode = 'ask' where id = v_provider;
    insert into public.appointments (customer_id, customer_slug, owner_id, owner_slug, provider_profile_id, date, time, duration_minutes, service_name, status, direction, service_type)
    values (v_customer, 'cliente-teste', v_provider, 'prest-teste', v_provider, current_date + 400, '14:00', 60, 'Eletricista', 'pending', 'incoming', 'service')
    returning id into v_appt_person;
    select count(*) into v_n from public.iuser_stories where ref_id = v_appt_person;
    if v_n <> 0 then raise exception 'modo perguntar não deveria publicar sozinho'; end if;
    select count(*) into v_n from public.story_booking_asks where appointment_id = v_appt_person;
    if v_n <> 1 then raise exception 'modo perguntar deveria criar a pergunta, veio %', v_n; end if;
    select count(*) into v_n from public.profile_notifications where profile_id = v_provider and kind = 'story_booking_ask' and ref_id = v_appt_person;
    if v_n <> 1 then raise exception 'modo perguntar deveria avisar o prestador, veio %', v_n; end if;

    -- quem não é o prestador não decide
    perform set_config('request.jwt.claims', json_build_object('sub', v_customer)::text, true);
    v_r := public.story_booking_decide(v_appt_person, 'show');
    if (v_r->>'error') <> 'not_provider' then raise exception 'cliente decidiu pelo prestador: %', v_r; end if;

    -- o prestador deixa para depois: continua pendente
    perform set_config('request.jwt.claims', json_build_object('sub', v_provider)::text, true);
    v_r := public.story_booking_decide(v_appt_person, 'later');
    if not (v_r->>'ok')::boolean then raise exception 'deixar para depois falhou: %', v_r; end if;
    select count(*) into v_n from public.story_booking_pending() p where p.appointment_id = v_appt_person;
    if v_n <> 1 then raise exception 'pendente deveria aparecer na lista, veio %', v_n; end if;

    -- mostrar: publica a história e fecha a pergunta
    v_r := public.story_booking_decide(v_appt_person, 'show');
    if not (v_r->>'ok')::boolean then raise exception 'mostrar falhou: %', v_r; end if;
    select count(*) into v_n from public.iuser_stories where kind = 'agendamento_pessoa' and ref_id = v_appt_person;
    if v_n <> 1 then raise exception 'mostrar deveria publicar 1 história, veio %', v_n; end if;
    v_r := public.story_booking_decide(v_appt_person, 'remove');
    if (v_r->>'error') <> 'already_decided' then raise exception 'pergunta respondida deveria fechar: %', v_r; end if;
    perform set_config('request.jwt.claims', '', true);

    -- modo 'hide': nunca publica nem pergunta
    perform set_config('request.jwt.claims', json_build_object('sub', v_provider)::text, true);
    v_r := public.story_set_booking_mode('hide');
    if not (v_r->>'ok')::boolean then raise exception 'mudar modo falhou: %', v_r; end if;
    perform set_config('request.jwt.claims', '', true);
    insert into public.appointments (customer_id, customer_slug, owner_id, owner_slug, provider_profile_id, date, time, duration_minutes, service_name, status, direction, service_type)
    values (v_customer, 'cliente-teste', v_provider, 'prest-teste', v_provider, current_date + 400, '15:00', 60, 'Pintura', 'pending', 'incoming', 'service')
    returning id into v_appt;
    select count(*) into v_n from public.story_booking_asks where appointment_id = v_appt;
    if v_n <> 0 then raise exception 'modo ocultar não deveria perguntar'; end if;
    select count(*) into v_n from public.iuser_stories where ref_id = v_appt;
    if v_n <> 0 then raise exception 'modo ocultar não deveria publicar'; end if;

    -- modo 'show': publica direto, sem pergunta
    perform set_config('request.jwt.claims', json_build_object('sub', v_provider)::text, true);
    v_r := public.story_set_booking_mode('show');
    perform set_config('request.jwt.claims', '', true);
    insert into public.appointments (customer_id, customer_slug, owner_id, owner_slug, provider_profile_id, date, time, duration_minutes, service_name, status, direction, service_type)
    values (v_customer, 'cliente-teste', v_provider, 'prest-teste', v_provider, current_date + 400, '16:00', 60, 'Limpeza', 'pending', 'incoming', 'service')
    returning id into v_appt;
    select count(*) into v_n from public.iuser_stories where kind = 'agendamento_pessoa' and ref_id = v_appt;
    if v_n <> 1 then raise exception 'modo mostrar deveria publicar direto, veio %', v_n; end if;

    -- modo inválido é recusado
    perform set_config('request.jwt.claims', json_build_object('sub', v_provider)::text, true);
    v_r := public.story_set_booking_mode('talvez');
    if (v_r->>'error') <> 'bad_mode' then raise exception 'modo inválido foi aceito: %', v_r; end if;
    perform set_config('request.jwt.claims', '', true);
end $$;

select 'OK: cenários dos agendamentos nas histórias passaram' as resultado;
rollback;
