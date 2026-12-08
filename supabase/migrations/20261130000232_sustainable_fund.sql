-- iUser: PROGRAMA DE CRÉDITO SUSTENTÁVEL (decisão do dono, 08/12/2026: sugestões aceitas)
--   1) TETO MENSAL DE MISSÕES REPETÍVEIS por pessoa: R$ 2 (padrão). Só as regras com recurring = true entram nele
--      (hoje: cliente trazido). Cadastros, marcos e indicações (saldo direto) NÃO entram no teto mensal.
--   2) FUNDO AUTOMÁTICO: credit_settings.fund_percent_bp (padrão 20%) da RECEITA LÍQUIDA de cada plano pago
--      (receita − comissão de indicação) vai para o orçamento de recompensas. Quando o fundo acaba, os ganhos
--      param (budget_empty). Pagamento repetido do mesmo evento não cria fundo em dobro.
--   3) COMISSÕES DA GRADUAÇÃO: Bronze 25%, Prata 30%, Ouro 35%, Platina 40%, Diamante 45% (antes 40/55/60/65/70).
--      Vale só para pagamentos NOVOS: cada comissão congela a taxa no momento em que é registrada.
--   4) LIVRO DA RECEITA (plan_revenue_ledger) e PAINEL DE CAIXA (admin_fund_overview) para ver o mês.
-- Rollback: supabase/rollbacks/sustainable_fund_rollback.sql
-- Depende de: 20261130000226 (credit_settings, credit_earning_rules), 227, 228 (cliente_trazido), 231 (limites),
--             20261029000000 (record_referral_commission, get_effective_commission, commission_cents).

-- ── 1. Configuração ────────────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE public.credit_settings DROP CONSTRAINT IF EXISTS credit_settings_monthly_cap_cents_check;
ALTER TABLE public.credit_settings ADD CONSTRAINT credit_settings_monthly_cap_cents_check CHECK (monthly_cap_cents >= 100);
ALTER TABLE public.credit_settings
    ADD COLUMN IF NOT EXISTS fund_percent_bp integer NOT NULL DEFAULT 2000 CHECK (fund_percent_bp BETWEEN 0 AND 10000);
UPDATE public.credit_settings SET monthly_cap_cents = 200, fund_percent_bp = 2000, updated_at = now() WHERE id = 1;

ALTER TABLE public.credit_earning_rules ADD COLUMN IF NOT EXISTS recurring boolean NOT NULL DEFAULT false;
UPDATE public.credit_earning_rules SET recurring = true WHERE code = 'cliente_trazido';

-- ── 2. Livro da receita dos planos (uma linha por pagamento e tipo de plano) ───────────────────────────────────
CREATE TABLE IF NOT EXISTS public.plan_revenue_ledger (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    period           text NOT NULL CHECK (period ~ '^[0-9]{4}-[0-9]{2}$'),
    paying_user      uuid NOT NULL,
    plan_type        text NOT NULL CHECK (plan_type IN ('prepaid', 'postpaid')),
    payment_id       text NOT NULL,
    gross_cents      bigint NOT NULL CHECK (gross_cents >= 0),
    commission_cents bigint NOT NULL CHECK (commission_cents >= 0),
    net_cents        bigint NOT NULL CHECK (net_cents >= 0),
    fund_cents       bigint NOT NULL CHECK (fund_cents >= 0),
    created_at       timestamptz NOT NULL DEFAULT now(),
    UNIQUE (payment_id, paying_user, plan_type)
);
ALTER TABLE public.plan_revenue_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_revenue_ledger FROM PUBLIC, anon, authenticated;

-- ── 3. Fundo: calcula a receita líquida, registra no livro e credita o orçamento (idempotente) ─────────────────
CREATE OR REPLACE FUNCTION public._fund_from_plan_revenue(p_paying uuid, p_plan_type text, p_gross bigint,
                                                          p_commission bigint, p_payment_id text)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_period text := to_char(now() AT TIME ZONE 'America/Porto_Velho', 'YYYY-MM');
    v_pct    integer;
    v_net    bigint;
    v_fund   bigint;
    v_rows   integer;
BEGIN
    IF p_gross IS NULL OR p_gross <= 0 THEN RETURN 0; END IF;
    SELECT fund_percent_bp INTO v_pct FROM public.credit_settings WHERE id = 1;
    v_net  := GREATEST(p_gross - COALESCE(p_commission, 0), 0);
    v_fund := floor(v_net * COALESCE(v_pct, 0) / 10000.0);

    INSERT INTO public.plan_revenue_ledger (period, paying_user, plan_type, payment_id, gross_cents, commission_cents, net_cents, fund_cents)
    VALUES (v_period, p_paying, p_plan_type, p_payment_id, p_gross, COALESCE(p_commission, 0), v_net, v_fund)
    ON CONFLICT (payment_id, paying_user, plan_type) DO NOTHING;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN RETURN 0; END IF;        -- reentrega do mesmo pagamento: não funda de novo

    IF v_fund > 0 THEN
        INSERT INTO public.reward_budget_entries (period, kind, amount_cents, ref, note)
        VALUES (v_period, 'credit', v_fund,
                'fund:' || p_payment_id || ':' || p_paying::text || ':' || p_plan_type,
                'Fundo de missões: ' || COALESCE(v_pct, 0) || ' bp da receita líquida do plano')
        ON CONFLICT (ref) DO NOTHING;
    END IF;
    RETURN v_fund;
END
$$;
REVOKE ALL ON FUNCTION public._fund_from_plan_revenue(uuid, text, bigint, bigint, text) FROM PUBLIC, anon, authenticated;

-- ── 4. Comissão: agora funda ANTES de olhar se há indicador (quem não tem indicador também paga o fundo) ───────
CREATE OR REPLACE FUNCTION public.record_referral_commission(
    p_paying_user uuid, p_plan_type text, p_base_cents bigint, p_payment_id text,
    p_subscription_id uuid DEFAULT NULL, p_plan_id uuid DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_upline uuid;
    v_eff jsonb;
    v_rate integer;
    v_amount bigint := 0;
    v_commission_id uuid;
    v_wallet_id uuid;
    v_level_name text;
    v_fund bigint;
BEGIN
    IF p_base_cents IS NULL OR p_base_cents <= 0 THEN
        RETURN jsonb_build_object('credited', false, 'reason', 'valor inválido');
    END IF;

    SELECT upline_id INTO v_upline FROM public.profiles WHERE id = p_paying_user;
    IF v_upline IS NOT NULL THEN
        v_eff := public.get_effective_commission(v_upline, p_plan_type);
        v_rate := (v_eff ->> 'commission_rate_bp')::integer;
        v_amount := public.commission_cents(p_base_cents, v_rate);
        v_level_name := v_eff ->> 'level';
    END IF;

    -- o fundo sai da receita LÍQUIDA (pagamento − comissão), com ou sem indicador
    v_fund := public._fund_from_plan_revenue(p_paying_user, p_plan_type, p_base_cents, v_amount, p_payment_id);

    IF v_upline IS NULL THEN
        RETURN jsonb_build_object('credited', false, 'reason', 'sem indicador', 'fund_cents', v_fund);
    END IF;

    INSERT INTO public.commissions (
        user_id, source_user_id, transaction_id, subscription_id, plan_id, plan_type,
        base_amount_cents, commission_rate_bp, commission_amount_cents, level_id, level_name_snapshot,
        is_custom_commission, commission_source, status
    ) VALUES (
        v_upline, p_paying_user, p_payment_id, p_subscription_id, p_plan_id, p_plan_type,
        p_base_cents, v_rate, v_amount, (v_eff ->> 'level_id')::uuid, v_level_name,
        (v_eff ->> 'is_custom')::boolean, v_eff ->> 'commission_source', 'credited'
    ) ON CONFLICT (transaction_id, user_id, plan_type) DO NOTHING
    RETURNING id INTO v_commission_id;

    IF v_commission_id IS NULL THEN
        RETURN jsonb_build_object('credited', false, 'reason', 'já registrada', 'fund_cents', v_fund);   -- reentrega do mesmo evento
    END IF;

    IF v_amount > 0 THEN
        INSERT INTO public.wallet_transactions (user_id, type, amount, source_subscription_id, source_payment_id, description)
        VALUES (
            v_upline, 'commission_credit', v_amount / 100.0, p_subscription_id, p_payment_id,
            format('Comissão de indicação — %s%% (%s)', trim(trailing '.' FROM trim(trailing '0' FROM round(v_rate / 100.0, 2)::text)), v_level_name)
        ) RETURNING id INTO v_wallet_id;
        UPDATE public.commissions SET wallet_transaction_id = v_wallet_id WHERE id = v_commission_id;
    END IF;

    RETURN jsonb_build_object('credited', v_amount > 0, 'commission_id', v_commission_id, 'upline_id', v_upline,
                              'rate_bp', v_rate, 'amount_cents', v_amount, 'level', v_level_name,
                              'source', v_eff ->> 'commission_source', 'fund_cents', v_fund);
END $$;

-- ── 5. Ganho: teto mensal só nas regras recorrentes; teto diário e limites por regra continuam ─────────────────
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

-- ── 6. Admin: teto mensal aceita R$ 1 e o fundo (%) é editável; auditado ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_credit_save_cap(p_admin uuid, p_monthly_cap_cents integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE old_cap integer;
BEGIN
    IF p_monthly_cap_cents IS NULL OR p_monthly_cap_cents < 100 THEN
        RAISE EXCEPTION 'O teto mensal é de pelo menos R$ 1' USING ERRCODE = '22023';
    END IF;
    SELECT monthly_cap_cents INTO old_cap FROM public.credit_settings WHERE id = 1 FOR UPDATE;
    UPDATE public.credit_settings SET monthly_cap_cents = p_monthly_cap_cents, updated_at = now() WHERE id = 1;
    IF old_cap IS DISTINCT FROM p_monthly_cap_cents THEN
        INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
        VALUES ('credit', 'monthly_cap_cents', to_jsonb(old_cap), to_jsonb(p_monthly_cap_cents), p_admin);
    END IF;
    RETURN jsonb_build_object('ok', true, 'monthly_cap_cents', p_monthly_cap_cents);
END $$;
REVOKE ALL ON FUNCTION public.admin_credit_save_cap(uuid, integer) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_credit_save_fund(p_admin uuid, p_fund_bp integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE old_bp integer;
BEGIN
    IF p_fund_bp IS NULL OR p_fund_bp < 0 OR p_fund_bp > 10000 THEN
        RAISE EXCEPTION 'O fundo precisa ficar entre 0%% e 100%%' USING ERRCODE = '22023';
    END IF;
    SELECT fund_percent_bp INTO old_bp FROM public.credit_settings WHERE id = 1 FOR UPDATE;
    UPDATE public.credit_settings SET fund_percent_bp = p_fund_bp, updated_at = now() WHERE id = 1;
    IF old_bp IS DISTINCT FROM p_fund_bp THEN
        INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
        VALUES ('credit', 'fund_percent_bp', to_jsonb(old_bp), to_jsonb(p_fund_bp), p_admin);
    END IF;
    RETURN jsonb_build_object('ok', true, 'fund_percent_bp', p_fund_bp);
END $$;
REVOKE ALL ON FUNCTION public.admin_credit_save_fund(uuid, integer) FROM PUBLIC, anon, authenticated;

-- ── 7. Admin: painel de caixa do mês (receita, comissões, fundo, gasto, saldo) ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_fund_overview(p_period text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    v_p      text := COALESCE(p_period, to_char(now() AT TIME ZONE 'America/Porto_Velho', 'YYYY-MM'));
    v_gross  bigint; v_comm bigint; v_net bigint; v_fund bigint; v_payers integer;
    v_spent  bigint; v_pct integer; v_cap integer; v_active integer;
BEGIN
    SELECT COALESCE(SUM(gross_cents), 0), COALESCE(SUM(commission_cents), 0), COALESCE(SUM(net_cents), 0),
           COALESCE(SUM(fund_cents), 0), count(DISTINCT paying_user)
      INTO v_gross, v_comm, v_net, v_fund, v_payers
      FROM public.plan_revenue_ledger WHERE period = v_p;
    SELECT COALESCE(SUM(CASE WHEN kind = 'debit' THEN amount_cents WHEN kind = 'refund' THEN -amount_cents ELSE 0 END), 0)
      INTO v_spent FROM public.reward_budget_entries WHERE period = v_p;
    SELECT fund_percent_bp, monthly_cap_cents INTO v_pct, v_cap FROM public.credit_settings WHERE id = 1;
    SELECT count(*) INTO v_active FROM public.profiles WHERE is_active AND NOT is_blocked;

    RETURN jsonb_build_object(
        'period', v_p,
        'gross_cents', v_gross,
        'commission_cents', v_comm,
        'net_cents', v_net,
        'fund_cents', v_fund,
        'spent_cents', v_spent,
        'fund_gap_cents', v_fund - v_spent,
        'budget_available_cents', public._budget_available(),
        'payers', v_payers,
        'active_people', v_active,
        'fund_percent_bp', v_pct,
        'mission_cap_cents', v_cap,
        'commission_avg_bp', CASE WHEN v_gross > 0 THEN round(v_comm * 10000.0 / v_gross) ELSE NULL END
    );
END $$;
REVOKE ALL ON FUNCTION public.admin_fund_overview(text) FROM PUBLIC, anon, authenticated;

-- ── 8. Comissões da graduação (só pagamentos novos; comissões já registradas mantêm a taxa congelada) ───────────
UPDATE public.network_levels AS nl
   SET commission_prepaid_bp = v.bp, commission_postpaid_bp = v.bp, updated_at = now()
  FROM (VALUES ('bronze', 2500), ('prata', 3000), ('ouro', 3500), ('platina', 4000), ('diamante', 4500))
       AS v(name, bp)
 WHERE lower(btrim(nl.name)) = v.name;

-- ── 9. Novidade no Fórum (só dados) ────────────────────────────────────────────────────────────────────────────
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.49', 'Crédito que se paga',
       'O programa de crédito agora cabe na receita do iUser: teto mensal menor e um fundo que sai do que sobra de cada plano.',
       ARRAY['Painel de caixa do crédito no Admin: receita, comissões, fundo, gasto e saldo do mês'],
       ARRAY['Teto mensal de missões repetíveis de R$ 2 por pessoa (cadastros e marcos ficam fora dele)',
             'Comissões da graduação: Bronze 25%, Prata 30%, Ouro 35%, Platina 40% e Diamante 45% (valem para pagamentos novos)'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.49');
