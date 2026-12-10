-- 20261130000256_referral_pool_milestones.sql
-- Decisão do dono (10/12/2026, opção 1): cada plano pago de R$ 100 paga R$ 30 na hora a quem indicou (carteira de comissões)
-- e R$ 20 que ficam PENDENTES até a pessoa trazida fazer uma ação obrigatória (cadastro de carro/loja ou 1ª compra).
-- Marcos de R$ 100: o saque libera N×R$ 100 quando o saldo cobre e as pessoas trazidas cumprem a meta do marco.
-- O saque junta crédito promocional e carteira de comissões. Missões opcionais valem R$ 2.
-- Rollback: supabase/rollbacks/referral_pool_milestones_rollback.sql
BEGIN;

-- ── 1. Configuração ──────────────────────────────────────────────────────────────
ALTER TABLE public.credit_settings ADD COLUMN IF NOT EXISTS referral_pool_cents integer NOT NULL DEFAULT 2000 CHECK (referral_pool_cents >= 0);
UPDATE public.credit_settings SET referral_pool_cents = 2000, updated_at = now() WHERE id = 1;

-- Comissão na hora: 30% do plano. O fundo fica em 28,58% da receita líquida (R$ 70) = R$ 20.
UPDATE public.network_levels SET commission_prepaid_bp = 3000, commission_postpaid_bp = 3000;
UPDATE public.credit_settings SET fund_percent_bp = 2858, updated_at = now() WHERE id = 1;

-- ── 2. Regras: obrigatórias do marco (gate) e opcionais a R$ 2 ───────────────────────
ALTER TABLE public.credit_earning_rules ADD COLUMN IF NOT EXISTS gate boolean NOT NULL DEFAULT false;
INSERT INTO public.credit_earning_rules (code, label, amount_cents, once_per_profile, recurring, referral, is_active, sort_order)
VALUES ('primeira_compra', 'Primeira compra no iUser', 500, true, false, false, true, 5)
ON CONFLICT (code) DO NOTHING;
UPDATE public.credit_earning_rules SET gate = true WHERE code IN ('cadastro_motorista', 'cadastro_loja', 'primeira_compra');
UPDATE public.credit_earning_rules SET amount_cents = 200 WHERE code IN ('seguir_pessoa', 'curtir_flash', 'comentar_flash', 'avaliar_compra');

-- ── 3. Pendências por indicado (privadas) ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.referral_pool (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    referrer_id   uuid NOT NULL,
    invitee_id    uuid NOT NULL,
    commission_id uuid UNIQUE,
    amount_cents  integer NOT NULL CHECK (amount_cents > 0),
    status        text NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'released')),
    created_at    timestamptz NOT NULL DEFAULT now(),
    released_at   timestamptz
);
CREATE INDEX IF NOT EXISTS referral_pool_invitee_idx ON public.referral_pool (invitee_id) WHERE status = 'locked';
CREATE INDEX IF NOT EXISTS referral_pool_referrer_idx ON public.referral_pool (referrer_id, status);
ALTER TABLE public.referral_pool ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.referral_pool FROM PUBLIC, anon, authenticated;

-- Cada comissão de plano (quem indicou recebe) abre uma pendência de R$ 20 ligada à pessoa trazida.
CREATE OR REPLACE FUNCTION public._referral_pool_on_commission()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF NEW.source_user_id IS NOT NULL AND NEW.user_id <> NEW.source_user_id AND NEW.status = 'credited' THEN
        INSERT INTO public.referral_pool (referrer_id, invitee_id, commission_id, amount_cents)
        VALUES (NEW.user_id, NEW.source_user_id, NEW.id,
                COALESCE((SELECT referral_pool_cents FROM public.credit_settings WHERE id = 1), 0))
        ON CONFLICT (commission_id) DO NOTHING;
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS commissions_referral_pool ON public.commissions;
CREATE TRIGGER commissions_referral_pool AFTER INSERT ON public.commissions
    FOR EACH ROW EXECUTE FUNCTION public._referral_pool_on_commission();

-- Quando a pessoa trazida cumpre uma obrigatória (crédito de regra com gate), libera as pendências dela para quem indicou.
CREATE OR REPLACE FUNCTION public._referral_pool_on_credit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
    r record;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.credit_earning_rules WHERE code = split_part(NEW.ref, ':', 2) AND gate) THEN
        RETURN NEW;
    END IF;
    FOR r IN
        UPDATE public.referral_pool SET status = 'released', released_at = now()
         WHERE invitee_id = NEW.profile_id AND status = 'locked'
        RETURNING id, referrer_id, amount_cents
    LOOP
        INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
        VALUES (r.referrer_id, r.amount_cents, 'Missão de quem você trouxe', 'pool:' || r.id::text);
    END LOOP;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS promo_credit_release_pool ON public.promo_credit_ledger;
CREATE TRIGGER promo_credit_release_pool AFTER INSERT ON public.promo_credit_ledger
    FOR EACH ROW WHEN (NEW.ref LIKE 'earn:%' AND NEW.amount_cents > 0)
    EXECUTE FUNCTION public._referral_pool_on_credit();

-- Primeira compra paga: concede a regra primeira_compra ao comprador (uma vez; nunca derruba o pedido).
CREATE OR REPLACE FUNCTION public._first_purchase_grant()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    BEGIN
        PERFORM public.grant_promo_earning(NEW.buyer_id, 'primeira_compra', 'ord:' || NEW.id::text);
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS orders_first_purchase_grant ON public.orders;
CREATE TRIGGER orders_first_purchase_grant AFTER UPDATE OF status ON public.orders
    FOR EACH ROW WHEN (NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' AND NEW.buyer_id IS NOT NULL)
    EXECUTE FUNCTION public._first_purchase_grant();

-- ── 4. Marcos: quantas pessoas trazidas cumprem a meta ───────────────────────────
CREATE OR REPLACE FUNCTION public._milestone_required(p_n integer)
RETURNS integer LANGUAGE sql IMMUTABLE AS $$
    -- Mesma dificuldade em todo marco: 1 pessoa trazida fazer a ação (o marco não fica mais difícil).
    SELECT 1
$$;

-- ── 5. Saque: junta crédito promocional e carteira de comissões, em marcos ─────────
ALTER TABLE public.promo_cashouts ADD COLUMN IF NOT EXISTS from_promo_cents integer NOT NULL DEFAULT 0;
ALTER TABLE public.promo_cashouts ADD COLUMN IF NOT EXISTS from_comm_cents integer NOT NULL DEFAULT 0;
UPDATE public.promo_cashouts SET from_promo_cents = amount_cents WHERE from_promo_cents = 0 AND from_comm_cents = 0;

CREATE OR REPLACE FUNCTION public.request_promo_cashout(p_pix_key text, p_pix_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_step integer;
    v_promo bigint;
    v_comm bigint;
    v_done integer;
    v_n integer := 0;
    v_amount bigint;
    v_from_promo bigint;
    v_from_comm bigint;
    v_own boolean;
    v_id uuid := gen_random_uuid();
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para sacar' USING ERRCODE = '42501'; END IF;
    IF NOT COALESCE((SELECT enabled FROM public.credit_settings WHERE id = 1), true) THEN
        RAISE EXCEPTION 'Os saques estão pausados agora' USING ERRCODE = '22023';
    END IF;
    IF p_pix_key IS NULL OR btrim(p_pix_key) = '' OR p_pix_type NOT IN ('cpf', 'cnpj', 'email', 'phone', 'random') THEN
        RAISE EXCEPTION 'Informe uma chave Pix válida' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('promo_cashout:' || v_uid::text, 0));
    IF EXISTS (SELECT 1 FROM public.promo_cashouts WHERE profile_id = v_uid AND status = 'pending') THEN
        RAISE EXCEPTION 'Você já tem um saque aguardando pagamento' USING ERRCODE = '22023';
    END IF;

    v_step := (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1);
    v_promo := public._promo_balance(v_uid);
    v_comm := ROUND(COALESCE((SELECT SUM(amount) FROM public.wallet_transactions WHERE user_id = v_uid), 0) * 100)::bigint;
    v_done := (SELECT COUNT(DISTINCT invitee_id) FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'released');
    v_own := EXISTS (SELECT 1 FROM public.promo_credit_ledger l JOIN public.credit_earning_rules r ON r.code = split_part(l.ref, ':', 2) WHERE l.profile_id = v_uid AND r.gate AND l.ref LIKE 'earn:%') OR EXISTS (SELECT 1 FROM public.promo_credit_pending p WHERE p.profile_id = v_uid AND p.status = 'pending' AND p.rule_code IN (SELECT code FROM public.credit_earning_rules WHERE gate));

    -- Maior marco que o saldo cobre E cujas pessoas trazidas já cumpriram a meta.
    FOR k IN 1..60 LOOP
        EXIT WHEN k * v_step > v_promo + v_comm OR public._milestone_required(k) > v_done OR (k = 1 AND NOT v_own);
        v_n := k;
    END LOOP;
    IF v_n = 0 THEN
        RAISE EXCEPTION 'O primeiro saque libera em R$ % com as missões do primeiro marco feitas', (v_step / 100)::text USING ERRCODE = '22023';
    END IF;

    v_amount := v_n * v_step;
    v_from_promo := LEAST(v_promo, v_amount);
    v_from_comm := v_amount - v_from_promo;

    INSERT INTO public.promo_cashouts (id, profile_id, amount_cents, pix_key, pix_key_type, from_promo_cents, from_comm_cents)
    VALUES (v_id, v_uid, v_amount, btrim(p_pix_key), p_pix_type, v_from_promo, v_from_comm);
    IF v_from_promo > 0 THEN
        INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
        VALUES (v_uid, -v_from_promo, 'Saque por Pix (crédito)', 'cashout:' || v_id::text);
    END IF;
    IF v_from_comm > 0 THEN
        INSERT INTO public.wallet_transactions (user_id, type, amount, description)
        VALUES (v_uid, 'withdrawal_debit', -(v_from_comm / 100.0), 'Saque por Pix (marco) ' || v_id::text);
    END IF;

    RETURN jsonb_build_object('cashout_id', v_id, 'amount_cents', v_amount, 'from_promo_cents', v_from_promo, 'from_comm_cents', v_from_comm, 'status', 'pending');
END
$$;
REVOKE ALL ON FUNCTION public.request_promo_cashout(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_promo_cashout(text, text) TO authenticated;

-- Recusado: devolve cada parte para onde saiu.
CREATE OR REPLACE FUNCTION public.resolve_promo_cashout(p_id uuid, p_status text, p_admin uuid, p_notes text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    c public.promo_cashouts;
BEGIN
    IF p_status NOT IN ('paid', 'rejected') THEN
        RAISE EXCEPTION 'Estado inválido' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO c FROM public.promo_cashouts WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Saque não encontrado' USING ERRCODE = 'P0002'; END IF;
    IF c.status <> 'pending' THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'already_resolved', 'status', c.status);
    END IF;

    UPDATE public.promo_cashouts
       SET status = p_status, resolved_at = now(), resolved_by = p_admin, admin_notes = p_notes
     WHERE id = p_id;
    IF p_status = 'rejected' THEN
        IF c.from_promo_cents > 0 THEN
            INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
            VALUES (c.profile_id, c.from_promo_cents, 'Saque recusado: estorno', 'cashout_refund:' || p_id::text);
        END IF;
        IF c.from_comm_cents > 0 THEN
            INSERT INTO public.wallet_transactions (user_id, type, amount, description)
            VALUES (c.profile_id, 'commission_credit', c.from_comm_cents / 100.0, 'Saque recusado: estorno ' || p_id::text);
        END IF;
    END IF;
    RETURN jsonb_build_object('ok', true, 'status', p_status);
END
$$;

-- ── 6. Progresso dos marcos para a tela ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_my_milestones()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_step integer := (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1);
    v_promo bigint;
    v_comm bigint;
    v_done integer;
    v_own boolean;
    v_marcos jsonb := '[]'::jsonb;
    k integer;
BEGIN
    IF v_uid IS NULL THEN RETURN NULL; END IF;
    v_promo := public._promo_balance(v_uid);
    v_comm := ROUND(COALESCE((SELECT SUM(amount) FROM public.wallet_transactions WHERE user_id = v_uid), 0) * 100)::bigint;
    v_done := (SELECT COUNT(DISTINCT invitee_id) FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'released');
    v_own := EXISTS (SELECT 1 FROM public.promo_credit_ledger l JOIN public.credit_earning_rules r ON r.code = split_part(l.ref, ':', 2) WHERE l.profile_id = v_uid AND r.gate AND l.ref LIKE 'earn:%') OR EXISTS (SELECT 1 FROM public.promo_credit_pending p WHERE p.profile_id = v_uid AND p.status = 'pending' AND p.rule_code IN (SELECT code FROM public.credit_earning_rules WHERE gate));
    FOR k IN 1..3 LOOP
        v_marcos := v_marcos || jsonb_build_object(
            'n', k,
            'amount_cents', k * v_step,
            'required_invitees', public._milestone_required(k),
            'money_ok', (v_promo + v_comm) >= k * v_step,
            'people_ok', v_done >= public._milestone_required(k),
            'own_ok', (k <> 1 OR v_own),
            'done', (v_promo + v_comm) >= k * v_step AND v_done >= public._milestone_required(k) AND (k <> 1 OR v_own));
    END LOOP;
    RETURN jsonb_build_object(
        'promo_cents', v_promo,
        'commission_cents', v_comm,
        'total_cents', v_promo + v_comm,
        'invitees_done', v_done,
        'step_cents', v_step,
        'pool_per_plan_cents', (SELECT referral_pool_cents FROM public.credit_settings WHERE id = 1),
        'saques_feitos', (SELECT COUNT(*) FROM public.promo_cashouts WHERE profile_id = v_uid AND status IN ('pending', 'paid')),
        'marcos', v_marcos,
        'pending_pool_cents', COALESCE((SELECT SUM(amount_cents) FROM public.referral_pool WHERE referrer_id = v_uid AND status = 'locked'), 0));
END
$$;
REVOKE ALL ON FUNCTION public.get_my_milestones() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_milestones() TO authenticated;

COMMIT;
