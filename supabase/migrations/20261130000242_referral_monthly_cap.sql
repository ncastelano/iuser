-- Teto MENSAL de ganho por indicação: R$ 300 por pessoa (anti-golpe).
-- Além do teto diário (credit_settings.daily_cap_cents, R$ 50, que já vale para todo ganho de ação),
-- os ganhos de regras de INDICAÇÃO somam um teto mensal próprio. Quem passa dele deixa de ganhar
-- no mês (reason 'referral_monthly_cap') e o aviso sai pelo motivo, sem gravar nada.
-- Regras de indicação = credit_earning_rules.referral = true (pessoa, motorista, serviço, loja,
-- cliente trazido e cliente novo). Os cadastros e marcos da própria pessoa não entram.
-- Rollback: supabase/rollbacks/referral_monthly_cap_rollback.sql

ALTER TABLE public.credit_settings
    ADD COLUMN IF NOT EXISTS referral_monthly_cap_cents integer NOT NULL DEFAULT 30000
    CHECK (referral_monthly_cap_cents >= 100);

ALTER TABLE public.credit_earning_rules
    ADD COLUMN IF NOT EXISTS referral boolean NOT NULL DEFAULT false;

UPDATE public.credit_earning_rules
   SET referral = true
 WHERE code IN ('cliente_trazido', 'cliente_novo_ativacao', 'cliente_novo_retencao',
                'pessoa_indicada', 'motorista_indicado', 'servico_indicado', 'loja_indicada');

-- Insere a checagem dentro de grant_promo_earning, logo antes do orçamento (um único ponto).
DO $$
DECLARE
    def text;
    anchor text := E'    IF public._budget_available() < v_amount THEN';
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
    decls text := E'    v_amount integer;\n    v_ref_cap integer;\n    v_ref_month bigint;\nBEGIN';
    new_def text;
BEGIN
    SELECT pg_get_functiondef('public.grant_promo_earning(uuid,text,text)'::regprocedure) INTO def;
    IF (length(def) - length(replace(def, anchor, ''))) / length(anchor) <> 1 THEN
        RAISE EXCEPTION 'âncora do orçamento não encontrada uma única vez';
    END IF;
    IF position(E'    v_amount integer;\nBEGIN' IN def) = 0 THEN
        RAISE EXCEPTION 'declarações de grant_promo_earning mudaram';
    END IF;
    new_def := replace(def, E'    v_amount integer;\nBEGIN', decls);
    new_def := replace(new_def, anchor, block || anchor);
    EXECUTE new_def;
END $$;

-- O card lê os dois tetos do banco (diário e mensal de indicação).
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
        'referral_monthly_cap_cents', (SELECT referral_monthly_cap_cents FROM public.credit_settings WHERE id = 1),
        'cashout_min_cents', (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1),
        'rules', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('code', r.code, 'label', r.label, 'amount_cents', r.amount_cents) ORDER BY r.sort_order)
              FROM public.credit_earning_rules r WHERE r.is_active
        ), '[]'::jsonb)
    );
$function$;
