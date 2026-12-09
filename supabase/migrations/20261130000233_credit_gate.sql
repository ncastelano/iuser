-- iUser: PORTÃO DAS MISSÕES DE CRÉDITO PROMOCIONAL (decisão do dono, 08/12/2026)
--   O crédito promocional só é criado quando AS DUAS condições valem:
--     1) a plataforma tem pelo menos credit_settings.missions_min_paid_plans pessoas que já pagaram um plano (padrão 5);
--     2) o saldo na conta Asaas cobre o orçamento disponível (o que já foi prometido e ainda não foi pago), com a
--        leitura do Asaas com no máximo 2 horas de idade.
--   Enquanto o portão estiver fechado, grant_promo_earning devolve reason = 'gate_closed' e NÃO grava nada.
--   O saldo do Asaas é guardado como foto (asaas_balance_cents + asaas_balance_at), atualizada pela rota
--   /api/internal/credit-gate (cron). Quem chama o app só vê se as missões estão abertas, nunca o saldo da conta.
-- Rollback: supabase/rollbacks/credit_gate_rollback.sql

ALTER TABLE public.credit_settings
    ADD COLUMN IF NOT EXISTS missions_min_paid_plans integer NOT NULL DEFAULT 5 CHECK (missions_min_paid_plans >= 0),
    ADD COLUMN IF NOT EXISTS asaas_balance_cents bigint,
    ADD COLUMN IF NOT EXISTS asaas_balance_at timestamptz;

-- Interno: as duas condições e o detalhe (só o servidor/banco usam)
CREATE OR REPLACE FUNCTION public._credit_gate()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_threshold integer;
    v_bal bigint;
    v_at timestamptz;
    v_paid integer;
    v_plans_ok boolean;
    v_asaas_ok boolean;
BEGIN
    SELECT missions_min_paid_plans, asaas_balance_cents, asaas_balance_at
      INTO v_threshold, v_bal, v_at
      FROM public.credit_settings WHERE id = 1;
    SELECT count(DISTINCT paying_user) INTO v_paid FROM public.plan_revenue_ledger WHERE gross_cents > 0;
    v_plans_ok := v_paid >= COALESCE(v_threshold, 0);
    v_asaas_ok := v_bal IS NOT NULL AND v_at IS NOT NULL AND v_at > now() - interval '2 hours'
                  AND v_bal >= public._budget_available();
    RETURN jsonb_build_object('paid_plans', v_paid, 'threshold', v_threshold,
                              'plans_ok', v_plans_ok, 'asaas_ok', v_asaas_ok,
                              'open', v_plans_ok AND v_asaas_ok);
END
$$;
REVOKE ALL ON FUNCTION public._credit_gate() FROM PUBLIC, anon, authenticated;

-- Público (logado): só o que o app mostra. Sem saldo da conta Asaas.
CREATE OR REPLACE FUNCTION public.get_credit_gate()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE g jsonb;
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta' USING ERRCODE = '42501'; END IF;
    g := public._credit_gate();
    RETURN jsonb_build_object('paid_plans', g->'paid_plans', 'threshold', g->'threshold', 'missions_open', (g->>'open')::boolean);
END
$$;
REVOKE ALL ON FUNCTION public.get_credit_gate() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_credit_gate() TO authenticated;

-- Servidor (cron): grava a foto do saldo da conta Asaas
CREATE OR REPLACE FUNCTION public.admin_set_asaas_balance(p_cents bigint)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF p_cents IS NULL OR p_cents < 0 THEN
        RAISE EXCEPTION 'Saldo inválido' USING ERRCODE = '22023';
    END IF;
    UPDATE public.credit_settings SET asaas_balance_cents = p_cents, asaas_balance_at = now(), updated_at = now() WHERE id = 1;
    RETURN jsonb_build_object('ok', true, 'asaas_balance_cents', p_cents);
END
$$;
REVOKE ALL ON FUNCTION public.admin_set_asaas_balance(bigint) FROM PUBLIC, anon, authenticated;

-- Ganho: mesmo de antes (232) + o portão no começo. Só o portão é novo.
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
    v_rec_month bigint;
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

    -- PORTÃO: pelo menos N pessoas já pagaram um plano e o saldo da conta Asaas cobre o orçamento
    IF NOT COALESCE((public._credit_gate() ->> 'open')::boolean, false) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'gate_closed');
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

    -- LIMITE POR REGRA (dia e mês)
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

    SELECT monthly_cap_cents, daily_cap_cents INTO v_cap, v_daily_cap FROM public.credit_settings WHERE id = 1;

    -- TETO DIÁRIO: soma todos os ganhos de ação do dia
    SELECT COALESCE(SUM(amount_cents), 0) INTO v_earned_day
      FROM public.promo_credit_ledger
     WHERE profile_id = p_profile AND amount_cents > 0 AND left(ref, 5) = 'earn:' AND created_at >= v_dia_ini;
    IF v_earned_day >= v_daily_cap THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'daily_cap');
    END IF;
    v_amount := LEAST(r.amount_cents, v_daily_cap - v_earned_day::integer);

    -- TETO MENSAL: só as regras RECORRENTES (missões repetíveis). Saldo direto (cadastros, marcos) não entra.
    IF r.recurring THEN
        SELECT COALESCE(SUM(l.amount_cents), 0) INTO v_rec_month
          FROM public.promo_credit_ledger l
         WHERE l.profile_id = p_profile AND l.amount_cents > 0 AND left(l.ref, 5) = 'earn:' AND l.created_at >= v_mes_ini
           AND split_part(l.ref, ':', 2) IN (SELECT code FROM public.credit_earning_rules WHERE recurring);
        IF v_rec_month >= v_cap THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'monthly_cap');
        END IF;
        v_amount := LEAST(v_amount, v_cap - v_rec_month::integer);
    END IF;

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
