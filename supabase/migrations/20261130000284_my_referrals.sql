-- Rede do saldo: as pessoas que a conta trouxe (indicados diretos), com o plano que têm hoje, quanto já
-- gastaram no plano pós-pago e quanto a conta já ganhou com cada uma. Só mostra a própria rede.
CREATE OR REPLACE FUNCTION public.get_my_referrals()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_pessoas jsonb := '[]'::jsonb;
    v_ganho_total bigint := 0;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('pessoas', v_pessoas, 'ganho_total_cents', 0);
    END IF;

    SELECT COALESCE(jsonb_agg(x ORDER BY x.ganho_cents DESC, x.name), '[]'::jsonb) INTO v_pessoas
    FROM (
        SELECT
            p.name,
            p."profileSlug",
            p.avatar_url,
            (SELECT pl.name FROM public.subscriptions s JOIN public.plans pl ON pl.id = s.plan_id
              WHERE s.user_id = p.id AND s.status = 'active'
                AND (s.current_period_end IS NULL OR s.current_period_end > now())
              ORDER BY s.created_at DESC LIMIT 1) AS plano_ativo,
            COALESCE((SELECT SUM(t.base) FROM (
                SELECT DISTINCT c.transaction_id, c.base_amount_cents AS base
                FROM public.commissions c
                WHERE c.source_user_id = p.id AND c.plan_type = 'postpaid') t), 0)::bigint AS pos_gasto_cents,
            COALESCE((SELECT SUM(c.commission_amount_cents) FROM public.commissions c
                      WHERE c.user_id = v_uid AND c.source_user_id = p.id), 0)::bigint AS ganho_cents
        FROM public.profiles p
        WHERE p.upline_id = v_uid
    ) x;

    SELECT COALESCE(SUM((e ->> 'ganho_cents')::bigint), 0) INTO v_ganho_total FROM jsonb_array_elements(v_pessoas) e;

    RETURN jsonb_build_object('pessoas', v_pessoas, 'ganho_total_cents', v_ganho_total);
END
$function$;

REVOKE ALL ON FUNCTION public.get_my_referrals() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_referrals() TO authenticated;
