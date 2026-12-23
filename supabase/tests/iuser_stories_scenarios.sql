-- Cenários das histórias do iUser (passo 1). Transação desfeita no fim (só LOCAL/staging).
-- Rodar: docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/iuser_stories_scenarios.sql
begin;

do $$
declare
    v_user uuid; v_driver uuid; v_store uuid; v_n int; v_id uuid; v_r jsonb; v_veh uuid; v_prod uuid; v_slug text;
begin
    select id into v_user from public.profiles where is_active and not coalesce(is_blocked,false) and "profileSlug" is not null order by created_at limit 1;
    select id into v_driver from public.profiles where is_active and not coalesce(is_blocked,false) and id <> v_user order by created_at limit 1;
    select id into v_store from public.stores where is_active and not coalesce(is_private,false) order by created_at limit 1;
    if v_user is null or v_driver is null or v_store is null then raise exception 'sem dados de teste (perfis/loja)'; end if;
    -- contas de teste sem dívida do pós-pago (a transação é desfeita no fim)
    delete from public.driver_postpaid_charges where driver_id in (v_user, v_driver);

    -- loja abriu: inativa -> ativa gera 1 história; ativar de novo não repete
    update public.stores set is_active = false where id = v_store;
    update public.stores set is_active = true where id = v_store;
    update public.stores set is_active = true where id = v_store;
    select count(*) into v_n from public.iuser_stories where kind = 'loja_abriu' and ref_id = v_store;
    if v_n <> 1 then raise exception 'loja_abriu: esperava 1, veio %', v_n; end if;

    -- produto à venda entra no ar (uma vez); editar não repete
    insert into public.products (name, slug, price, type, listing_type, is_active, store_id, owner_id)
    values ('Teste camiseta', 'teste-camiseta-' || gen_random_uuid(), 10, 'physical', 'sale', true, v_store, null) returning id into v_prod;
    select count(*) into v_n from public.iuser_stories where kind = 'produto_publicado' and ref_id = v_prod;
    if v_n <> 1 then raise exception 'produto_publicado: esperava 1, veio %', v_n; end if;
    update public.products set name = 'Teste camiseta nova' where id = v_prod;
    select count(*) into v_n from public.iuser_stories where kind = 'produto_publicado' and ref_id = v_prod;
    if v_n <> 1 then raise exception 'editar produto não deve repetir história, veio %', v_n; end if;

    -- serviço de pessoa publicado
    insert into public.products (name, slug, price, type, listing_type, is_active, owner_id)
    values ('Eletricista teste', 'eletricista-teste-' || gen_random_uuid(), 0, 'service', 'service_offer', true, v_driver);
    select count(*) into v_n from public.iuser_stories where kind = 'servico_publicado' and actor_id = v_driver;
    if v_n < 1 then raise exception 'servico_publicado: não gerou história'; end if;

    -- publicação de pessoa
    insert into public.products (name, slug, price, type, listing_type, is_active, owner_id)
    values ('Dica do dia teste', 'dica-teste-' || gen_random_uuid(), 0, 'physical', 'publication', true, v_user);
    select count(*) into v_n from public.iuser_stories where kind = 'publicacao_feita' and actor_id = v_user;
    if v_n < 1 then raise exception 'publicacao_feita: não gerou história'; end if;

    -- desapego não vira história
    insert into public.products (name, slug, price, type, listing_type, is_active, owner_id)
    values ('Bicicleta usada teste', 'bicicleta-teste-' || gen_random_uuid(), 50, 'physical', 'desapego', true, v_user);
    select count(*) into v_n from public.iuser_stories where text like 'Bicicleta usada teste%';
    if v_n <> 0 then raise exception 'desapego não deveria virar história'; end if;

    -- veículo cadastrado (a placa não pode sair no texto); a conta de teste não pode ter veículo do mesmo tipo
    delete from public.driver_vehicles where driver_id = v_driver;
    insert into public.driver_vehicles (driver_id, car_model, car_brand, car_plate, vehicle_kind)
    values (v_driver, 'Onix', 'Chevrolet', 'ABC1D23', 'carro') returning id into v_veh;
    select count(*) into v_n from public.iuser_stories where kind = 'veiculo_cadastrado' and ref_id = v_veh;
    if v_n <> 1 then raise exception 'veiculo_cadastrado: esperava 1, veio %', v_n; end if;
    if exists (select 1 from public.iuser_stories where ref_id = v_veh and text like '%ABC1D23%') then
        raise exception 'a placa não pode aparecer na história';
    end if;

    -- venda da loja: só quando vira 'paid'; sem nome do comprador
    insert into public.orders (store_id, buyer_id, total_amount, status, payment_method, delivery_option, checkout_id)
    values (v_store, v_user, 25, 'pending', 'pix', 'pickup', gen_random_uuid());
    select count(*) into v_n from public.iuser_stories where kind = 'venda_loja' and store_id = v_store;
    if v_n <> 0 then raise exception 'pedido pendente não é venda, veio %', v_n; end if;
    update public.orders set status = 'paid' where store_id = v_store and buyer_id = v_user and total_amount = 25;
    select count(*) into v_n from public.iuser_stories where kind = 'venda_loja' and store_id = v_store;
    if v_n <> 1 then raise exception 'venda_loja: esperava 1, veio %', v_n; end if;

    -- serviço feito: sem nome de quem foi atendido
    insert into public.appointments (store_id, store_name, customer_id, customer_slug, owner_id, owner_slug, date, time, duration_minutes, service_name, status, direction, service_type)
    values (v_store, 'Loja teste', v_user, 'cliente-teste', (select owner_id from public.stores where id = v_store), 'dona-teste', current_date, '10:00', 30, 'Corte teste', 'confirmed', 'incoming', 'service')
    returning id into v_id;
    update public.appointments set completed_at = now() where id = v_id;
    select count(*) into v_n from public.iuser_stories where kind = 'servico_feito' and ref_id = v_id;
    if v_n <> 1 then raise exception 'servico_feito: esperava 1, veio %', v_n; end if;
    if exists (select 1 from public.iuser_stories s join public.profiles p on p.id = v_user
                where s.ref_id = v_id and s.text like '%' || p.name || '%') then
        raise exception 'servico_feito não pode dizer quem foi atendido';
    end if;

    -- contar que entrei: cada toque vira uma história nova
    perform set_config('request.jwt.claims', json_build_object('sub', v_user)::text, true);
    v_r := public.story_join_iuser();
    if not (v_r->>'ok')::boolean then raise exception 'story_join_iuser falhou: %', v_r; end if;
    v_r := public.story_join_iuser();
    select count(*) into v_n from public.iuser_stories where kind = 'pessoa_entrou' and actor_id = v_user;
    if v_n <> 2 then raise exception 'pessoa_entrou: esperava 2 toques, veio %', v_n; end if;

    -- esconder de todos (o autor é o motorista): some da leitura pública; mostrar de novo volta
    select i.id into v_id from public.iuser_stories i where i.kind = 'veiculo_cadastrado' and i.ref_id = v_veh;
    perform set_config('request.jwt.claims', json_build_object('sub', v_driver)::text, true);
    v_r := public.story_set_visibility(v_id, true, null);
    if not (v_r->>'ok')::boolean then raise exception 'esconder falhou: %', v_r; end if;
    set local role anon;
    select count(*) into v_n from public.get_iuser_stories(100, null) g where g.id = v_id;
    reset role;
    if v_n <> 0 then raise exception 'escondido de todos ainda aparece na leitura pública'; end if;
    v_r := public.story_set_visibility(v_id, false, null);
    set local role anon;
    select count(*) into v_n from public.get_iuser_stories(100, null) g where g.id = v_id;
    reset role;
    if v_n <> 1 then raise exception 'mostrar de novo não voltou: %', v_n; end if;

    -- esconder só para uma pessoa (o usuário de teste): anônimo vê; ele não vê
    v_r := public.story_set_visibility(v_id, true, v_user);
    set local role anon;
    select count(*) into v_n from public.get_iuser_stories(100, null) g where g.id = v_id;
    reset role;
    if v_n <> 1 then raise exception 'anônimo deveria ver a história escondida só para uma pessoa, veio %', v_n; end if;
    perform set_config('request.jwt.claims', json_build_object('sub', v_user)::text, true);
    set local role authenticated;
    select count(*) into v_n from public.get_iuser_stories(100, null) g where g.id = v_id;
    reset role;
    if v_n <> 0 then raise exception 'escondido para o usuário ainda aparece para ele'; end if;

    -- quem não é o autor não consegue esconder
    v_r := public.story_set_visibility(v_id, true, null);
    if (v_r->>'error') <> 'not_owner' then raise exception 'estranho conseguiu esconder: %', v_r; end if;

    -- conta bloqueada: as histórias dela somem da leitura
    perform set_config('request.jwt.claims', '', true);
    select "profileSlug" into v_slug from public.profiles where id = v_user;
    update public.profiles set is_blocked = true where id = v_user;
    set local role anon;
    if exists (select 1 from public.get_iuser_stories(100, null) g where g.actor_slug = v_slug) then
        raise exception 'história de conta bloqueada apareceu';
    end if;
    reset role;
    update public.profiles set is_blocked = false where id = v_user;
end $$;

-- anônimo não lê a tabela direto
set local role anon;
do $$ begin
    begin
        perform 1 from public.iuser_stories limit 1;
        raise exception 'anon leu a tabela direto';
    exception when insufficient_privilege then null;
    end;
end $$;
reset role;

select 'OK: cenários das histórias passaram' as resultado;
rollback;
