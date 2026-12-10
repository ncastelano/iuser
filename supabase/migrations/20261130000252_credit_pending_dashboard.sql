-- 20261130000252_credit_pending_dashboard.sql
-- Cadastro com pendência já criada entra só UMA vez (pela pendência), para não contar em dobro.
-- A LIBERAR inclui as ações pendentes (promo_credit_pending, migração 251) e devolve a lista (pending_items).
-- A LIBERAR no painel de Comissões: soma das conquistas ÚNICAS já cumpridas que ainda não foram lançadas (programa fechado).
-- Campo novo pending_cents em get_my_credit_dashboard. Não entra no saldo (saldo = só o que foi lançado e pode ser sacado).
-- Mesma função da 20261130000249; só este campo muda. Rollback: supabase/rollbacks/credit_dashboard_pending_rollback.sql
-- 20261130000249_credit_dashboard_steps_done.sql
-- Passos do cadastro no painel de Comissões: "feito" agora segue o REQUISITO (veículo com selfie, foto e Pix;
-- loja com todas as missões de cadastro), e não só o lançamento do crédito. Antes, enquanto o programa estava
-- fechado (nenhum crédito é lançado), a pessoa que já tinha cumprido continuava vendo "Fazer".
-- Campo novo em cada passo: "paid" = o crédito já foi lançado (só depois que o programa abre).
-- Mesma função e mesmos campos da 20261130000230; só estes dois passos mudam. Reaplicável (CREATE OR REPLACE).
-- Rollback: supabase/rollbacks/credit_dashboard_steps_done_rollback.sql (reaplica a 20261130000230).
-- Rollback: supabase/rollbacks/credit_dashboard_rollback.sql
CREATE OR REPLACE FUNCTION public.get_my_credit_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_mes_ini timestamptz := date_trunc('month', now() AT TIME ZONE 'America/Porto_Velho') AT TIME ZONE 'America/Porto_Velho';
    v_cap integer;
    v_min integer;
    v_month_earned bigint;
    v_total_earned bigint;
    v_pending boolean;
    v_has_store boolean;
    v_store_done boolean;
    v_driver_done boolean;
    v_store_paid boolean;
    v_driver_paid boolean;
    v_invitees jsonb;
    v_total int;
    v_qualified int;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta' USING ERRCODE = '42501'; END IF;

    SELECT monthly_cap_cents, cashout_min_cents INTO v_cap, v_min FROM public.credit_settings WHERE id = 1;
    SELECT COALESCE(SUM(amount_cents), 0) INTO v_month_earned FROM public.promo_credit_ledger
     WHERE profile_id = v_uid AND amount_cents > 0 AND left(ref, 5) = 'earn:' AND created_at >= v_mes_ini;
    SELECT COALESCE(SUM(amount_cents), 0) INTO v_total_earned FROM public.promo_credit_ledger
     WHERE profile_id = v_uid AND amount_cents > 0 AND left(ref, 5) = 'earn:';
    SELECT EXISTS (SELECT 1 FROM public.promo_cashouts WHERE profile_id = v_uid AND status = 'pending') INTO v_pending;

    -- Passos próprios: feito = já há crédito dessa ação para mim
    -- PAGO = o crédito já foi lançado (só existe com o programa aberto). FEITO = o requisito está cumprido,
    -- o mesmo critério que a rotina de crédito usa para lançar (_motorista_aprovado; cadastro da loja com todas as missões 'once').
    v_driver_paid := EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE profile_id = v_uid AND left(ref, length('earn:cadastro_motorista:' || v_uid::text || ':')) = 'earn:cadastro_motorista:' || v_uid::text || ':');
    v_driver_done := v_driver_paid OR public._motorista_aprovado(v_uid);
    SELECT EXISTS (SELECT 1 FROM public.stores s WHERE s.owner_id = v_uid AND s.is_active) INTO v_has_store;
    v_store_paid := EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE profile_id = v_uid AND left(ref, length('earn:cadastro_loja:' || v_uid::text || ':')) = 'earn:cadastro_loja:' || v_uid::text || ':');
    v_store_done := v_store_paid OR (
        v_has_store AND EXISTS (SELECT 1 FROM public.store_missions m WHERE m.is_active AND m.kind = 'once')
        AND NOT EXISTS (
            SELECT 1 FROM public.stores st
             CROSS JOIN LATERAL public._store_mission_status(st.id) ms
             WHERE st.owner_id = v_uid AND st.is_active AND ms.kind = 'once' AND ms.applies AND NOT ms.done
        )
    );

    -- Convidados diretos (perfil.upline_id = eu)
    SELECT count(*), count(*) FILTER (WHERE public._cadastro_pessoa_completo(pr.id) AND public._pessoa_comprou_ou_correu(pr.id) AND public._pessoa_missoes(pr.id) >= 2)
      INTO v_total, v_qualified
      FROM public.profiles pr WHERE pr.upline_id = v_uid;

    SELECT COALESCE(jsonb_agg(x ORDER BY x->>'joined_at' DESC), '[]'::jsonb) INTO v_invitees FROM (
        SELECT jsonb_build_object(
            'name', COALESCE(NULLIF(btrim(pr.name), ''), 'Usuário'),
            'profile_slug', pr."profileSlug",
            'avatar_url', pr.avatar_url,
            'joined_at', pr.created_at,
            'cadastro', public._cadastro_pessoa_completo(pr.id),
            'compra', public._pessoa_comprou_ou_correu(pr.id),
            'missoes', public._pessoa_missoes(pr.id),
            'has_store', EXISTS (SELECT 1 FROM public.stores s WHERE s.owner_id = pr.id AND s.is_active),
            'driver', public._motorista_aprovado(pr.id),
            'service', EXISTS (SELECT 1 FROM public.appointments a WHERE a.provider_profile_id = pr.id AND a.status::text IN ('confirmed', 'completed')),
            'earned_cents', (
                SELECT COALESCE(SUM(l.amount_cents), 0) FROM public.promo_credit_ledger l
                 WHERE l.profile_id = v_uid AND l.amount_cents > 0 AND (
                       l.ref LIKE 'earn:pessoa_indicada:' || v_uid::text || ':' || pr.id::text || '%'
                    OR l.ref LIKE 'earn:motorista_indicado:' || v_uid::text || ':' || pr.id::text || '%'
                    OR l.ref LIKE 'earn:servico_indicado:' || v_uid::text || ':' || pr.id::text || '%'
                    OR l.ref LIKE 'earn:cliente_trazido:' || v_uid::text || ':' || pr.id::text || '%'
                    OR l.ref IN (SELECT 'earn:loja_indicada:' || v_uid::text || ':' || s.id::text FROM public.stores s WHERE s.owner_id = pr.id)
                 )
            )
        ) AS x
          FROM public.profiles pr
         WHERE pr.upline_id = v_uid
         ORDER BY pr.created_at DESC
         LIMIT 20
    ) q;

    RETURN jsonb_build_object(
        'balance_cents', public._promo_balance(v_uid),
        'cashout_min_cents', v_min,
        'can_cashout', (public._promo_balance(v_uid) >= v_min AND NOT v_pending),
        'pending_cashout', v_pending,
        'monthly_cap_cents', v_cap,
        'earned_month_cents', v_month_earned,
        'earned_total_cents', v_total_earned,
        'pending_cents', (
            (CASE WHEN v_driver_done AND NOT v_driver_paid AND NOT EXISTS (SELECT 1 FROM public.promo_credit_pending WHERE profile_id = v_uid AND rule_code = 'cadastro_motorista' AND status = 'pending') THEN COALESCE((SELECT amount_cents FROM public.credit_earning_rules WHERE code = 'cadastro_motorista'), 0) ELSE 0 END)
          + (CASE WHEN v_store_done AND NOT v_store_paid AND NOT EXISTS (SELECT 1 FROM public.promo_credit_pending WHERE profile_id = v_uid AND rule_code = 'cadastro_loja' AND status = 'pending') THEN COALESCE((SELECT amount_cents FROM public.credit_earning_rules WHERE code = 'cadastro_loja'), 0) ELSE 0 END)
          + COALESCE((SELECT SUM(amount_cents) FROM public.promo_credit_pending WHERE profile_id = v_uid AND status = 'pending'), 0)
        ),
        'pending_items', (
            SELECT COALESCE(jsonb_agg(jsonb_build_object('label', x.label, 'amount_cents', x.amount_cents, 'created_at', x.created_at) ORDER BY x.created_at DESC), '[]'::jsonb)
              FROM (
                    SELECT label, amount_cents, created_at FROM public.promo_credit_pending WHERE profile_id = v_uid AND status = 'pending'
                    UNION ALL
                    SELECT 'Cadastro do veículo (selfie, foto e Pix)', COALESCE((SELECT amount_cents FROM public.credit_earning_rules WHERE code = 'cadastro_motorista'), 0), now()
                     WHERE v_driver_done AND NOT v_driver_paid AND NOT EXISTS (SELECT 1 FROM public.promo_credit_pending WHERE profile_id = v_uid AND rule_code = 'cadastro_motorista' AND status = 'pending')
                    UNION ALL
                    SELECT 'Cadastro da loja', COALESCE((SELECT amount_cents FROM public.credit_earning_rules WHERE code = 'cadastro_loja'), 0), now()
                     WHERE v_store_done AND NOT v_store_paid AND NOT EXISTS (SELECT 1 FROM public.promo_credit_pending WHERE profile_id = v_uid AND rule_code = 'cadastro_loja' AND status = 'pending')
                    ORDER BY created_at DESC LIMIT 20
                   ) x
        ),
        'network_earned_cents', (
            SELECT COALESCE(SUM(l.amount_cents), 0) FROM public.promo_credit_ledger l
             WHERE l.profile_id = v_uid AND l.amount_cents > 0 AND (
                   l.ref LIKE 'earn:pessoa_indicada:' || v_uid::text || ':%'
                OR l.ref LIKE 'earn:motorista_indicado:' || v_uid::text || ':%'
                OR l.ref LIKE 'earn:servico_indicado:' || v_uid::text || ':%'
                OR l.ref LIKE 'earn:cliente_trazido:' || v_uid::text || ':%'
                OR l.ref LIKE 'earn:loja_indicada:' || v_uid::text || ':%')
        ),
        'invited_total', v_total,
        'invited_qualified', v_qualified,
        'invitees', v_invitees,
        'steps', jsonb_build_array(
            jsonb_build_object('code', 'cadastro_motorista', 'label', 'Cadastrar seu veículo (selfie, foto do carro e Pix)', 'amount_cents', (SELECT amount_cents FROM public.credit_earning_rules WHERE code = 'cadastro_motorista'), 'done', v_driver_done, 'paid', v_driver_paid, 'href', '/painel-motorista?aba=veiculo'),
            jsonb_build_object('code', 'cadastro_loja', 'label', 'Completar o cadastro da sua loja', 'amount_cents', (SELECT amount_cents FROM public.credit_earning_rules WHERE code = 'cadastro_loja'), 'done', v_store_done, 'paid', v_store_paid, 'href', '/criar-loja'),
            jsonb_build_object('code', 'missao_descricao', 'label', 'Escrever uma descrição no seu perfil', 'amount_cents', NULL, 'done', EXISTS (SELECT 1 FROM public.profiles pr WHERE pr.id = v_uid AND (btrim(COALESCE(pr.bio, '')) <> '' OR btrim(COALESCE(pr.description, '')) <> '')), 'href', '/painel-perfil'),
            jsonb_build_object('code', 'missao_seguir', 'label', 'Seguir 3 perfis ou lojas', 'amount_cents', NULL, 'done', (SELECT count(*) FROM public.follows f WHERE f.follower_id = v_uid) >= 3, 'href', '/social'),
            jsonb_build_object('code', 'missao_avaliar', 'label', 'Avaliar uma compra ou serviço', 'amount_cents', NULL, 'done', EXISTS (SELECT 1 FROM public.product_reviews pv WHERE pv.profile_id = v_uid) OR EXISTS (SELECT 1 FROM public.appointment_reviews ar WHERE ar.reviewer_id = v_uid), 'href', '/atividade?aba=pedidos'),
            jsonb_build_object('code', 'missao_flash', 'label', 'Publicar um Flash', 'amount_cents', NULL, 'done', EXISTS (SELECT 1 FROM public.flashes fl WHERE fl.author_id = v_uid), 'href', '/flash?novo=1')
        )
    );
END
$$;
REVOKE ALL ON FUNCTION public.get_my_credit_dashboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_credit_dashboard() TO authenticated;
