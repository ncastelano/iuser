-- iUser: LIMITES DO CRÉDITO PROMOCIONAL (decisão do dono, 07/12/2026)
--   • TETO DIÁRIO por pessoa (padrão R$ 50): nenhum dia paga mais que isso, somando todas as ações.
--   • Por regra: máximo POR DIA e máximo POR MÊS (ex.: pessoa indicada até 5 por mês). Vazio = sem limite próprio.
--   • minutes_estimate: tempo estimado de UMA vez da ação, só para o simulador (vazio = a ação não entra no tempo).
--   • TETO MENSAL (R$ 300) continua valendo por cima de tudo.
-- Ao passar de um limite, grant_promo_earning NÃO grava nada e devolve o motivo (daily_cap, rule_daily_limit, rule_monthly_limit).
-- Quando sobra pouco do teto diário, paga o que cabe ('partial_cap').
-- Rollback: supabase/rollbacks/credit_limits_rollback.sql

ALTER TABLE public.credit_settings
    ADD COLUMN IF NOT EXISTS daily_cap_cents integer NOT NULL DEFAULT 5000 CHECK (daily_cap_cents >= 100);
ALTER TABLE public.credit_earning_rules
    ADD COLUMN IF NOT EXISTS daily_limit integer CHECK (daily_limit IS NULL OR daily_limit > 0),
    ADD COLUMN IF NOT EXISTS monthly_limit integer CHECK (monthly_limit IS NULL OR monthly_limit > 0),
    ADD COLUMN IF NOT EXISTS minutes_estimate integer CHECK (minutes_estimate IS NULL OR minutes_estimate >= 0);

-- Ganho: agora confere teto diário e limites por regra (mesma assinatura e mesmo retorno da 228).
CREATE OR REPLACE FUNCTION public.grant_promo_earning(p_profile uuid, p_rule text, p_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    r        public.credit_earning_rules;
    v_prefix text;
    v_ref    text;
    v_month  text := to_char(now() AT TIME ZONE 'America/Porto_Velho', 'YYYY-MM');
    v_mes_ini timestamptz := date_trunc('month', now() AT TIME ZONE 'America/Porto_Velho') AT TIME ZONE 'America/Porto_Velho';
    v_dia_ini timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Porto_Velho') AT TIME ZONE 'America/Porto_Velho';
    v_cap    integer;
    v_daily_cap integer;
    v_earned bigint;
    v_earned_day bigint;
    v_count_day bigint;
    v_count_month bigint;
    v_amount integer;
BEGIN
    IF p_profile IS NULL OR p_ref IS NULL OR p_ref = '' THEN
        RAISE EXCEPTION 'Ganho sem pessoa ou sem referência' USING ERRCODE = '22023';
    END IF;
    IF NOT COALESCE((SELECT enabled FROM public.credit_settings WHERE id = 1), true) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'paused');
    END IF;
    SELECT * INTO r FROM public.credit_earning_rules WHERE code = p_rule AND is_active;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'rule_off');
    END IF;

    v_prefix := 'earn:' || r.code || ':' || p_profile::text || ':';
    v_ref := v_prefix || p_ref;
    IF EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE ref = v_ref) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'duplicate');
    END IF;
    IF r.once_per_profile AND EXISTS (
        SELECT 1 FROM public.promo_credit_ledger
         WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix
    ) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'already_granted');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('credit_budget', 0));

    -- LIMITE POR REGRA (dia e mês): conta os ganhos desta regra para esta pessoa
    IF r.daily_limit IS NOT NULL THEN
        SELECT count(*) INTO v_count_day FROM public.promo_credit_ledger
         WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix AND amount_cents > 0 AND created_at >= v_dia_ini;
        IF v_count_day >= r.daily_limit THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'rule_daily_limit');
        END IF;
    END IF;
    IF r.monthly_limit IS NOT NULL THEN
        SELECT count(*) INTO v_count_month FROM public.promo_credit_ledger
         WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix AND amount_cents > 0 AND created_at >= v_mes_ini;
        IF v_count_month >= r.monthly_limit THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'rule_monthly_limit');
        END IF;
    END IF;

    -- TETO MENSAL e TETO DIÁRIO (somam só ganhos de ação; estornos e saques ficam de fora)
    SELECT monthly_cap_cents, daily_cap_cents INTO v_cap, v_daily_cap FROM public.credit_settings WHERE id = 1;
    SELECT COALESCE(SUM(amount_cents), 0) INTO v_earned
      FROM public.promo_credit_ledger
     WHERE profile_id = p_profile AND amount_cents > 0 AND left(ref, 5) = 'earn:' AND created_at >= v_mes_ini;
    IF v_earned >= v_cap THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'monthly_cap');
    END IF;
    SELECT COALESCE(SUM(amount_cents), 0) INTO v_earned_day
      FROM public.promo_credit_ledger
     WHERE profile_id = p_profile AND amount_cents > 0 AND left(ref, 5) = 'earn:' AND created_at >= v_dia_ini;
    IF v_earned_day >= v_daily_cap THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'daily_cap');
    END IF;

    v_amount := LEAST(r.amount_cents, v_cap - v_earned::integer, v_daily_cap - v_earned_day::integer);

    IF public._budget_available() < v_amount THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'budget_empty');
    END IF;

    INSERT INTO public.reward_budget_entries (period, kind, amount_cents, ref, note)
    VALUES (v_month, 'debit', v_amount, 'earn-budget:' || v_ref, 'crédito: ' || r.code);
    INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
    VALUES (p_profile, v_amount, 'Ganho: ' || r.label, v_ref);

    RETURN jsonb_build_object('granted', true, 'amount_cents', v_amount,
        'reason', CASE WHEN v_amount < r.amount_cents THEN 'partial_cap' ELSE 'granted' END);
END
$$;
REVOKE ALL ON FUNCTION public.grant_promo_earning(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- Admin: salva o teto diário e os limites/minutos de cada regra (com auditoria). Só o serviço chama.
CREATE OR REPLACE FUNCTION public.admin_credit_save_limits(p_admin uuid, p_daily_cap_cents integer, p_rules jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    old_daily integer;
    rule record;
    old_row public.credit_earning_rules;
BEGIN
    IF p_daily_cap_cents IS NULL OR p_daily_cap_cents < 100 THEN
        RAISE EXCEPTION 'O teto diário é de pelo menos R$ 1' USING ERRCODE = '22023';
    END IF;
    SELECT daily_cap_cents INTO old_daily FROM public.credit_settings WHERE id = 1 FOR UPDATE;
    UPDATE public.credit_settings SET daily_cap_cents = p_daily_cap_cents, updated_at = now() WHERE id = 1;
    IF old_daily IS DISTINCT FROM p_daily_cap_cents THEN
        INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
        VALUES ('credit', 'daily_cap_cents', to_jsonb(old_daily), to_jsonb(p_daily_cap_cents), p_admin);
    END IF;
    FOR rule IN SELECT * FROM jsonb_to_recordset(COALESCE(p_rules, '[]'::jsonb))
        AS x(code text, daily_limit int, monthly_limit int, minutes_estimate int)
    LOOP
        SELECT * INTO old_row FROM public.credit_earning_rules WHERE code = rule.code FOR UPDATE;
        IF NOT FOUND THEN CONTINUE; END IF;
        UPDATE public.credit_earning_rules
           SET daily_limit = rule.daily_limit, monthly_limit = rule.monthly_limit,
               minutes_estimate = rule.minutes_estimate, updated_at = now()
         WHERE code = rule.code
           AND (daily_limit IS DISTINCT FROM rule.daily_limit OR monthly_limit IS DISTINCT FROM rule.monthly_limit
                OR minutes_estimate IS DISTINCT FROM rule.minutes_estimate);
        IF FOUND THEN
            INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
            VALUES ('credit', 'limits:' || rule.code,
                    jsonb_build_object('daily', old_row.daily_limit, 'monthly', old_row.monthly_limit, 'minutes', old_row.minutes_estimate),
                    jsonb_build_object('daily', rule.daily_limit, 'monthly', rule.monthly_limit, 'minutes', rule.minutes_estimate), p_admin);
        END IF;
    END LOOP;
    RETURN jsonb_build_object('ok', true);
END
$$;
REVOKE ALL ON FUNCTION public.admin_credit_save_limits(uuid, integer, jsonb) FROM PUBLIC, anon, authenticated;

-- Minutos e limites começam vazios: o dono preenche no Admin (nada inventado aqui).
