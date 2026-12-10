-- 20261130000251_credit_pending.sql
-- A LIBERAR de verdade: quando uma ação de crédito acontece com o programa FECHADO, ela vira uma pendência
-- (a pessoa vê no card "A liberar") e é lançada quando o programa abre. A pendência segue os limites da
-- liberação (dia, mês, teto e orçamento). A venda de plano NÃO entra aqui: é comissão real (carteira de comissões).
-- Tabela promo_credit_pending (sem acesso direto do app), grant_promo_earning (gera a pendência com o portão fechado),
-- _credit_release_pending (lança as pendências, de 10 em 10 minutos e só com o portão aberto) e get_my_credit_dashboard
-- (devolve o total e a lista). Rollback: supabase/rollbacks/credit_pending_rollback.sql
CREATE TABLE IF NOT EXISTS public.promo_credit_pending (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    rule_code    text NOT NULL,
    source_ref   text NOT NULL,
    ref          text NOT NULL UNIQUE,
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    label        text NOT NULL,
    status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'released', 'discarded')),
    note         text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    settled_at   timestamptz
);
CREATE INDEX IF NOT EXISTS promo_credit_pending_open_idx ON public.promo_credit_pending (profile_id) WHERE status = 'pending';
ALTER TABLE public.promo_credit_pending ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_credit_pending FROM PUBLIC, anon, authenticated;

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

    v_prefix := 'earn:' || r.code || ':' || p_profile::text || ':';
    v_ref := v_prefix || p_ref;

    -- PORTÃO FECHADO: a ação NÃO é lançada, mas fica PENDENTE (a pessoa vê em "A liberar" e recebe quando o programa abrir).
    -- Sem os limites de dia e mês: eles são conferidos na hora da liberação. Não repete: uma linha por referência.
    IF NOT COALESCE((public._credit_gate() ->> 'open')::boolean, false) THEN
        IF EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE ref = v_ref)
           OR EXISTS (SELECT 1 FROM public.promo_credit_pending WHERE ref = v_ref) THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'duplicate');
        END IF;
        IF r.once_per_profile AND (
            EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix)
            OR EXISTS (SELECT 1 FROM public.promo_credit_pending WHERE profile_id = p_profile AND rule_code = r.code AND status = 'pending')
        ) THEN
            RETURN jsonb_build_object('granted', false, 'reason', 'already_granted');
        END IF;
        INSERT INTO public.promo_credit_pending (profile_id, rule_code, source_ref, ref, amount_cents, label)
        VALUES (p_profile, r.code, p_ref, v_ref, r.amount_cents, r.label)
        ON CONFLICT (ref) DO NOTHING;
        RETURN jsonb_build_object('granted', false, 'reason', 'pending', 'amount_cents', r.amount_cents);
    END IF;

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
$$;;

-- Lança as pendências quando o portão está aberto. Cada uma passa pela mesma concessão (com os limites).
-- Se o limite do dia/mês ou o orçamento ainda não deixarem, continua pendente. Regra desligada ou duplicada = descartada.
CREATE OR REPLACE FUNCTION public._credit_release_pending()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    p record;
    g jsonb;
    n integer := 0;
BEGIN
    IF NOT COALESCE((public._credit_gate() ->> 'open')::boolean, false) THEN
        RETURN 0;
    END IF;
    FOR p IN SELECT * FROM public.promo_credit_pending WHERE status = 'pending' ORDER BY created_at LIMIT 500 LOOP
        g := public.grant_promo_earning(p.profile_id, p.rule_code, p.source_ref);
        IF COALESCE((g->>'granted')::boolean, false) THEN
            UPDATE public.promo_credit_pending SET status = 'released', settled_at = now(), note = 'lançado' WHERE id = p.id;
            n := n + 1;
        ELSIF g->>'reason' IN ('duplicate', 'already_granted', 'rule_off') THEN
            UPDATE public.promo_credit_pending SET status = 'discarded', settled_at = now(), note = g->>'reason' WHERE id = p.id;
        ELSE
            UPDATE public.promo_credit_pending SET note = g->>'reason' WHERE id = p.id;
        END IF;
    END LOOP;
    RETURN n;
END
$$;
REVOKE ALL ON FUNCTION public._credit_release_pending() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  PERFORM cron.unschedule('credit-pending-release')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'credit-pending-release');
  PERFORM cron.schedule('credit-pending-release', '*/10 * * * *', 'SELECT public._credit_release_pending()');
END $$;

