-- 20261130000257_my_missions.sql
-- Missões por marco com ESTADO (feita ou a fazer) para a pessoa logada. Só leitura.
-- Feita = há crédito lançado (ou pendente) para ela com a regra. Rollback: supabase/rollbacks/my_missions_rollback.sql
CREATE OR REPLACE FUNCTION public.get_my_missions()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_gate jsonb;
    v_opc jsonb;
    v_people jsonb;
BEGIN
    IF v_uid IS NULL THEN RETURN NULL; END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'code', r.code, 'label', r.label, 'amount_cents', r.amount_cents,
               'done', EXISTS (SELECT 1 FROM public.promo_credit_ledger l WHERE l.profile_id = v_uid AND l.ref LIKE 'earn:' || r.code || ':%')
                    OR EXISTS (SELECT 1 FROM public.promo_credit_pending p WHERE p.profile_id = v_uid AND p.rule_code = r.code AND p.status = 'pending')
           ) ORDER BY r.sort_order), '[]'::jsonb)
      INTO v_gate
      FROM public.credit_earning_rules r
     WHERE r.gate AND r.is_active;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'code', r.code, 'label', r.label, 'amount_cents', r.amount_cents,
               'done', EXISTS (SELECT 1 FROM public.promo_credit_ledger l WHERE l.profile_id = v_uid AND l.ref LIKE 'earn:' || r.code || ':%')
                    OR EXISTS (SELECT 1 FROM public.promo_credit_pending p WHERE p.profile_id = v_uid AND p.rule_code = r.code AND p.status = 'pending')
           ) ORDER BY r.sort_order), '[]'::jsonb)
      INTO v_opc
      FROM public.credit_earning_rules r
     WHERE NOT r.gate AND r.is_active AND r.code IN ('seguir_pessoa', 'curtir_flash', 'comentar_flash', 'avaliar_compra');

    v_people := (SELECT jsonb_agg(jsonb_build_object('n', m, 'required', public._milestone_required(m),
                       'done', (SELECT COUNT(DISTINCT invitee_id) FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'released')))
                  FROM generate_series(1, 3) AS m);

    RETURN jsonb_build_object('gate', v_gate, 'optional', v_opc, 'people', v_people,
                              'pool_per_plan_cents', (SELECT referral_pool_cents FROM public.credit_settings WHERE id = 1),
                              'saques_feitos', (SELECT COUNT(*) FROM public.promo_cashouts WHERE profile_id = v_uid AND status IN ('pending', 'paid')));
END
$$;
REVOKE ALL ON FUNCTION public.get_my_missions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_missions() TO authenticated;
