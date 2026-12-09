-- Rollback de 20261130000242: tira o teto mensal de indicação (o teto diário continua).
-- Remove exatamente o bloco que a migração inseriu em grant_promo_earning.
DO $$
DECLARE
    def text;
    block text := E'    -- TETO MENSAL DE INDICAÇÃO (anti-golpe): soma só as regras de indicação do mês\n'
               || E'    IF r.referral THEN\n'
               || E'        SELECT referral_monthly_cap_cents INTO v_ref_cap FROM public.credit_settings WHERE id = 1;\n'
               || E'        SELECT COALESCE(SUM(l.amount_cents), 0) INTO v_ref_month\n'
               || E'          FROM public.promo_credit_ledger l\n'
               || E'         WHERE l.profile_id = p_profile AND l.amount_cents > 0 AND left(l.ref, 5) = ''earn:'' AND l.created_at >= v_mes_ini\n'
               || E'           AND split_part(l.ref, '':'', 2) IN (SELECT code FROM public.credit_earning_rules WHERE referral);\n'
               || E'        IF v_ref_month >= v_ref_cap THEN\n'
               || E'            RETURN jsonb_build_object(''granted'', false, ''reason'', ''referral_monthly_cap'');\n'
               || E'        END IF;\n'
               || E'        v_amount := LEAST(v_amount, v_ref_cap - v_ref_month::integer);\n'
               || E'    END IF;\n\n';
BEGIN
    SELECT pg_get_functiondef('public.grant_promo_earning(uuid,text,text)'::regprocedure) INTO def;
    IF position(block IN def) = 0 THEN
        RAISE EXCEPTION 'bloco do teto de indicação não encontrado (já removido?)';
    END IF;
    def := replace(def, block, '');
    def := replace(def, E'    v_amount integer;\n    v_ref_cap integer;\n    v_ref_month bigint;\nBEGIN', E'    v_amount integer;\nBEGIN');
    EXECUTE def;
END $$;

ALTER TABLE public.credit_earning_rules DROP COLUMN IF EXISTS referral;
ALTER TABLE public.credit_settings DROP COLUMN IF EXISTS referral_monthly_cap_cents;

CREATE OR REPLACE FUNCTION public.get_credit_program()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'enabled', (SELECT enabled FROM public.credit_settings WHERE id = 1),
        'monthly_cap_cents', (SELECT monthly_cap_cents FROM public.credit_settings WHERE id = 1),
        'daily_cap_cents', (SELECT daily_cap_cents FROM public.credit_settings WHERE id = 1),
        'cashout_min_cents', (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1),
        'rules', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('code', r.code, 'label', r.label, 'amount_cents', r.amount_cents) ORDER BY r.sort_order)
              FROM public.credit_earning_rules r WHERE r.is_active
        ), '[]'::jsonb)
    );
$function$;
