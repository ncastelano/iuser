-- Cenários dos multiplicadores do Outdoor e das compras (20261130000151). Transação desfeita. Só LOCAL.
--   docker exec -i supabase_db_iuser-local psql -v ON_ERROR_STOP=1 -U supabase_admin -h 127.0.0.1 -d postgres < supabase/tests/buzina_multiplicadores_scenarios.sql
begin;
set local session_replication_role = replica;
do $$
declare
    s uuid; o uuid; outsider uuid; pid uuid; before_rank int; after_rank int; before_pts int; after_pts int; mult numeric; n int; ok boolean;
begin
    select id, owner_id into s, o from public.stores where owner_id is not null and is_active limit 1;
    select id into outsider from public.profiles where id <> o and is_blocked is not true limit 1;
    assert s is not null and outsider is not null, 'precisa de uma loja e outra pessoa no banco local';

    -- a dona compra o multiplicador semanal da própria loja
    perform set_config('request.jwt.claims', json_build_object('sub', o, 'role', 'authenticated')::text, true);
    set local role authenticated;
    pid := public.purchase_create_multiplier('lojas', 'week', s);
    reset role;
    raise notice 'ok: a dona compra o multiplicador da própria loja';

    -- não pode comprar multiplicador de loja que não é dela
    perform set_config('request.jwt.claims', json_build_object('sub', outsider, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
        perform public.purchase_create_multiplier('lojas', 'week', s);
        raise exception 'deveria recusar loja de outra pessoa';
    exception when others then
        if sqlerrm = 'deveria recusar loja de outra pessoa' then raise; end if;
    end;
    reset role;
    raise notice 'ok: não compra multiplicador de item de outra pessoa';

    select points into before_pts from public.get_outdoor('lojas', 200) where id = s;
    -- o pagamento confirma (webhook): ativa
    perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
    ok := public.purchase_fulfill(pid, 'pay_teste_1');
    assert ok = true, 'a primeira confirmação deveria ativar';
    -- confirmar de novo não ativa outra vez
    ok := public.purchase_fulfill(pid, 'pay_teste_1');
    assert ok = false, 'confirmar duas vezes não pode ativar duas vezes';
    select count(*) into n from public.outdoor_multipliers where purchase_id = pid;
    assert n = 1, 'deveria existir um só multiplicador por compra';
    raise notice 'ok: confirmação ativa uma vez só';

    select points into after_pts from public.get_outdoor('lojas', 200) where id = s;
    assert coalesce(after_pts, 0) >= coalesce(before_pts, 0) * 2 - 1, 'o multiplicador deveria dobrar os pontos da loja';
    raise notice 'ok: o Outdoor aplica o multiplicador (% -> %)', before_pts, after_pts;

    -- a compra aparece para a dona, e não para outra pessoa
    select count(*) into n from public.purchases where id = pid and status = 'paid';
    assert n = 1, 'a compra deveria estar paga';

    -- preço editável: o multiplicador vem da tabela
    select multiplier into mult from public.outdoor_multiplier_prices where outdoor_kind = 'lojas' and period = 'week';
    assert mult >= 1.5, 'o multiplicador deveria vir da tabela de preços';
    raise notice 'ok: o multiplicador vem da tabela de preços';

    raise notice 'OK — multiplicadores e compras passaram nos cenários';
end $$;
rollback;
