-- iUser Conquistas, etapa 1 — cenários (transação desfeita; só LOCAL)
-- docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/tests/conquistas_etapa1_scenarios.sql
begin;
create temp table _ok (n int, nome text, ok boolean) on commit drop;

-- Personagens: convidador (inv) e convidado (conv) são contas NOVAS (sem histórico), mais uma loja de terceiro (dono = dono3).
do $$ declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-inv@exemplo.test', jsonb_build_object('name', 'Convidador Teste', 'profileSlug', 'teste-inv-' || left(a::text, 8)), now(), now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-conv@exemplo.test', jsonb_build_object('name', 'Convidado Teste', 'profileSlug', 'teste-conv-' || left(b::text, 8)), now(), now());
  create temp table _p on commit drop as
  select a as inv, b as conv,
         (select s.owner_id from public.stores s where s.owner_id <> public.get_default_upline_id() order by s.id limit 1) as dono3,
         (select s.id from public.stores s where s.owner_id <> public.get_default_upline_id() order by s.id limit 1) as loja3;
end $$;

-- limpa o estado das duas pessoas para o teste
do $$ declare p record; begin
  select * into p from _p;
  delete from public.profile_points_events where profile_id in (p.inv, p.conv);
  delete from public.profile_points where profile_id in (p.inv, p.conv);
  delete from public.account_devices where user_id in (p.inv, p.conv);
  update public.profiles set upline_id = null where id = p.conv;
end $$;

-- 1) cadastro pelo link NÃO dá pontos sozinho
do $$ declare p record; v int; begin
  select * into p from _p;
  update public.profiles set upline_id = p.inv where id = p.conv;
  select coalesce(sum(points),0) into v from public.profile_points_events where profile_id = p.inv and action = 'invite_signup';
  insert into _ok values (1, 'cadastro pelo link não pontua', v = 0);
end $$;

-- 2) 1ª compra paga do convidado em loja de terceiro pontua o convidador (e a compra pontua o convidado)
do $$ declare p record; o uuid; v int; w int; begin
  select * into p from _p;
  insert into public.orders (checkout_id, store_id, buyer_id, status, total_amount) values (gen_random_uuid(), p.loja3, p.conv, 'preparing', 10) returning id into o;
  update public.orders set status = 'paid' where id = o;
  select coalesce(sum(points),0) into v from public.profile_points_events where profile_id = p.inv and action = 'invite_signup';
  select coalesce(sum(points),0) into w from public.profile_points_events where profile_id = p.conv and action = 'purchase_completed';
  insert into _ok values (2, 'compra paga do convidado conta o convite', v > 0 and w > 0);
  create temp table _o on commit drop as select o as id;
end $$;

-- 3) disputa decidida com culpa estorna a compra E o convite (era a única atividade); total volta
do $$ declare p record; o uuid; v int; w int; t int; begin
  select * into p from _p; select id into o from _o;
  insert into public.delivery_disputes (order_id, store_id, customer_id, reason, status) values (o, p.loja3, p.conv, 'not_received', 'open');
  update public.delivery_disputes set status = 'decided', outcome = 'store_at_fault' where order_id = o;
  select coalesce(sum(points),0) into v from public.profile_points_events where profile_id = p.inv and action = 'invite_signup';
  select coalesce(sum(points),0) into w from public.profile_points_events where profile_id = p.conv and action = 'purchase_completed';
  select coalesce(total,0) into t from public.profile_points where profile_id = p.inv;
  insert into _ok values (3, 'disputa estorna compra e convite', v = 0 and w = 0 and t = 0);
end $$;

-- 4) estornar de novo não desconta duas vezes
do $$ declare p record; o uuid; c int; begin
  select * into p from _p; select id into o from _o;
  perform public._revoke_points(p.conv, 'purchase_completed', o::text, 'teste');
  select count(*) into c from public.profile_points_events where profile_id = p.conv and action = 'purchase_completed' and kind = 'reversal';
  insert into _ok values (4, 'estorno é idempotente', c = 1);
end $$;

-- 5) compra na loja do PRÓPRIO convidador não conta o convite
do $$ declare p record; o uuid; v int; s uuid; begin
  select * into p from _p;
  delete from public.profile_points_events where profile_id = p.inv; delete from public.profile_points where profile_id = p.inv;
  select id into s from public.stores where owner_id = p.dono3 limit 1;
  update public.profiles set upline_id = null where id = p.conv;
  update public.profiles set upline_id = p.dono3 where id = p.conv;
  insert into public.orders (checkout_id, store_id, buyer_id, status, total_amount) values (gen_random_uuid(), s, p.conv, 'preparing', 10) returning id into o;
  update public.orders set status = 'paid' where id = o;
  select coalesce(sum(points),0) into v from public.profile_points_events where profile_id = p.dono3 and action = 'invite_signup' and base_ref = p.conv::text;
  insert into _ok values (5, 'compra com o próprio convidador não conta', v = 0);
end $$;

-- 6) mesmo aparelho: convidado e convidador no mesmo aparelho não contam o convite
do $$ declare p record; o uuid; v int; h text := public._device_hash('11111111-2222-3333-4444-555555555555'); begin
  select * into p from _p;
  update public.profiles set upline_id = null where id = p.conv;
  update public.profiles set upline_id = p.inv where id = p.conv;
  insert into public.account_devices (user_id, device_hash) values (p.inv, h), (p.conv, h) on conflict do nothing;
  delete from public.profile_points_events where profile_id = p.inv and action = 'invite_signup';
  insert into public.orders (checkout_id, store_id, buyer_id, status, total_amount) values (gen_random_uuid(), p.loja3, p.conv, 'preparing', 10) returning id into o;
  update public.orders set status = 'paid' where id = o;
  select coalesce(sum(points),0) into v from public.profile_points_events where profile_id = p.inv and action = 'invite_signup';
  insert into _ok values (6, 'mesmo aparelho não conta o convite', v = 0);
end $$;

-- 7) moderação: avaliação ocultada perde os pontos; restaurada, ganha de volta (sem passar do original)
do $$ declare p record; r uuid; pr uuid; v1 int; v2 int; v3 int; begin
  select * into p from _p;
  select id into pr from public.products where store_id = p.loja3 limit 1;
  insert into public.product_reviews (product_id, store_id, profile_id, rating, comment) values (pr, p.loja3, p.conv, 5, 'teste') returning id into r;
  select coalesce(sum(points),0) into v1 from public.profile_points_events where profile_id = p.conv and action = 'review_given' and base_ref = r::text;
  insert into public.content_moderation (target_type, target_id, status, source, author_id) values ('product_review', r, 'hidden', 'admin', p.conv);
  select coalesce(sum(points),0) into v2 from public.profile_points_events where profile_id = p.conv and action = 'review_given' and base_ref = r::text;
  update public.content_moderation set status = 'cleared' where target_type = 'product_review' and target_id = r;
  update public.content_moderation set status = 'cleared' where target_type = 'product_review' and target_id = r;
  select coalesce(sum(points),0) into v3 from public.profile_points_events where profile_id = p.conv and action = 'review_given' and base_ref = r::text;
  insert into _ok values (7, 'ocultar tira e restaurar devolve', v1 > 0 and v2 = 0 and v3 = v1);
end $$;

-- 8) deixar de seguir estorna; seguir de novo não devolve
do $$ declare p record; v1 int; v2 int; v3 int; begin
  select * into p from _p;
  delete from public.follows where follower_id = p.conv and following_id = p.dono3;
  delete from public.profile_points_events where profile_id = p.conv and action = 'follow_given';
  insert into public.follows (follower_id, following_id) values (p.conv, p.dono3);
  select coalesce(sum(points),0) into v1 from public.profile_points_events where profile_id = p.conv and action = 'follow_given' and base_ref = p.dono3::text;
  delete from public.follows where follower_id = p.conv and following_id = p.dono3;
  select coalesce(sum(points),0) into v2 from public.profile_points_events where profile_id = p.conv and action = 'follow_given' and base_ref = p.dono3::text;
  insert into public.follows (follower_id, following_id) values (p.conv, p.dono3);
  select coalesce(sum(points),0) into v3 from public.profile_points_events where profile_id = p.conv and action = 'follow_given' and base_ref = p.dono3::text;
  insert into _ok values (8, 'unfollow estorna e refollow não devolve', v1 > 0 and v2 = 0 and v3 = 0);
end $$;

-- 9) total da pessoa bate com a soma do livro (convidado)
do $$ declare p record; a int; b int; begin
  select * into p from _p;
  select coalesce(total,0) into a from public.profile_points where profile_id = p.conv;
  select coalesce(sum(points),0) into b from public.profile_points_events where profile_id = p.conv;
  insert into _ok values (9, 'total = soma do livro', a = b);
end $$;

-- 10) aparelho: 1ª conta criada passa, 2ª no mesmo aparelho é recusada; aparelho do dono do iUser é isento
do $$ declare d text := 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'; u1 uuid := gen_random_uuid(); u2 uuid := gen_random_uuid(); ok2 boolean := false; begin
  insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values (u1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-aparelho-1@exemplo.test', jsonb_build_object('name', 'Teste 1', 'device_id', d), now(), now());
  begin
    insert into auth.users (id, instance_id, aud, role, email, raw_user_meta_data, created_at, updated_at)
    values (u2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teste-aparelho-2@exemplo.test', jsonb_build_object('name', 'Teste 2', 'device_id', d), now(), now());
  exception when sqlstate '23514' then ok2 := true; end;
  insert into _ok values (10, '2ª conta no mesmo aparelho é recusada', ok2);
  insert into _ok values (11, 'código do aparelho não fica na conta', not exists (select 1 from auth.users where id = u1 and raw_user_meta_data ? 'device_id'));
  update auth.users set raw_user_meta_data = raw_user_meta_data || jsonb_build_object('device_id', d) where id = u1;
  insert into _ok values (16, 'regravar os metadados também tira o código', not exists (select 1 from auth.users where id = u1 and raw_user_meta_data ? 'device_id'));
  insert into _ok values (12, 'pergunta antes: aparelho cheio = false', public.signup_device_allowed(d) = false);
  insert into public.account_devices (user_id, device_hash) values (public.get_default_upline_id(), public._device_hash(d)) on conflict do nothing;
  insert into _ok values (13, 'aparelho do dono do iUser é isento', public.signup_device_allowed(d) = true);
  insert into _ok values (14, 'conta sem código do aparelho continua livre', public.signup_device_allowed(null) = true);
end $$;

-- 15) app não lê nem escreve as tabelas novas; só chama as duas funções públicas
do $$ begin
  insert into _ok values (15, 'tabelas sem acesso do app',
    not has_table_privilege('authenticated', 'public.account_devices', 'SELECT')
    and not has_table_privilege('anon', 'public.signup_device_settings', 'SELECT')
    and not has_function_privilege('authenticated', 'public._revoke_points(uuid,text,text,text)', 'EXECUTE')
    and has_function_privilege('anon', 'public.signup_device_allowed(text)', 'EXECUTE')
    and not has_function_privilege('anon', 'public.register_my_device(text)', 'EXECUTE'));
end $$;

select n, nome, ok from _ok order by n;
select count(*) filter (where ok) as passou, count(*) as total from _ok;
rollback;
