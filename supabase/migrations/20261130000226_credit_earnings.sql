-- iUser: CRÉDITO PROMOCIONAL POR AÇÃO + SAQUE POR PIX A PARTIR DE R$ 100 (decisão do dono, 07/12/2026)
--
-- Quem paga é o ORÇAMENTO DE RECOMPENSAS (reward_budget_entries) — o mesmo lugar de onde saem as comissões de plano.
--   • Cada ganho DEBITA o orçamento na hora (reserva). Sem saldo no orçamento, o ganho NÃO é concedido (retorna
--     granted=false, reason='budget_empty') — nunca se cria crédito sem dinheiro reservado.
--   • O ganho cai em promo_credit_ledger (saldo promocional, positivo). Idempotente por ref.
--   • SAQUE: ao chegar em credit_settings.cashout_min_cents (R$ 100), a pessoa pede o saque por Pix pelo saldo inteiro.
--     O pedido debita o saldo (lançamento negativo) e entra em promo_cashouts como 'pending'. O servidor paga por Pix e
--     marca 'paid', ou rejeita e o saldo volta (lançamento de estorno). O orçamento NÃO é mexido no saque (já foi reservado).
-- Tabelas sem acesso do app: tudo por função. Pix do saque fica nesta tabela (privada), nunca em profiles.
-- Ganhos ainda SEM gatilho automático (cadastro completo, cliente novo, patente, medalha): ligados em migração própria.
-- Rollback: supabase/rollbacks/credit_earnings_rollback.sql

CREATE TABLE IF NOT EXISTS public.credit_settings (
    id              integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    enabled         boolean NOT NULL DEFAULT true,
    cashout_min_cents integer NOT NULL DEFAULT 10000 CHECK (cashout_min_cents >= 1000),
    updated_at      timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.credit_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.credit_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.credit_settings FROM PUBLIC, anon, authenticated;

-- Regras de ganho (quanto cada ação dá). Valor em centavos.
CREATE TABLE IF NOT EXISTS public.credit_earning_rules (
    code            text PRIMARY KEY CHECK (code ~ '^[a-z0-9_]{3,40}$'),
    label           text NOT NULL,
    amount_cents    integer NOT NULL CHECK (amount_cents > 0),
    once_per_profile boolean NOT NULL DEFAULT true,
    is_active       boolean NOT NULL DEFAULT true,
    sort_order      integer NOT NULL DEFAULT 0,
    updated_at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.credit_earning_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.credit_earning_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.credit_earning_rules TO anon, authenticated;
DROP POLICY IF EXISTS credit_earning_rules_read ON public.credit_earning_rules;
CREATE POLICY credit_earning_rules_read ON public.credit_earning_rules FOR SELECT TO anon, authenticated USING (is_active);

INSERT INTO public.credit_earning_rules (code, label, amount_cents, once_per_profile, sort_order) VALUES
    ('cadastro_loja',          'Cadastro da loja completo',                     1000, true,  10),
    ('cadastro_motorista',     'Cadastro de motorista completo',                1000, true,  20),
    ('cliente_novo_ativacao',  'Cliente novo: primeira compra ou corrida',       100, false, 30),
    ('cliente_novo_retencao',  'Cliente novo: segunda compra em 30 dias',        100, false, 40)
ON CONFLICT (code) DO NOTHING;

-- Pedidos de saque por Pix (privada: sem acesso do app).
CREATE TABLE IF NOT EXISTS public.promo_cashouts (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount_cents  integer NOT NULL CHECK (amount_cents > 0),
    pix_key       text NOT NULL,
    pix_key_type  text NOT NULL CHECK (pix_key_type IN ('cpf', 'cnpj', 'email', 'phone', 'random')),
    status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'rejected')),
    admin_notes   text,
    requested_at  timestamptz NOT NULL DEFAULT now(),
    resolved_at   timestamptz,
    resolved_by   uuid
);
CREATE INDEX IF NOT EXISTS promo_cashouts_profile_idx ON public.promo_cashouts (profile_id);
CREATE UNIQUE INDEX IF NOT EXISTS promo_cashouts_one_pending_idx ON public.promo_cashouts (profile_id) WHERE status = 'pending';
ALTER TABLE public.promo_cashouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_cashouts FROM PUBLIC, anon, authenticated;

-- ── Ganho: concede o crédito, debitando o orçamento. Só o servidor/gatilhos chamam (nunca o app). ─────────────────────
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
    -- Mesma ação, mesma referência, mesma pessoa: uma vez só.
    IF EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE ref = v_ref) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'duplicate');
    END IF;
    -- Ação que vale uma vez por pessoa (cadastro): confere pelo prefixo exato (left, não LIKE, porque '_' é curinga).
    IF r.once_per_profile AND EXISTS (
        SELECT 1 FROM public.promo_credit_ledger
         WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix
    ) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'already_granted');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('credit_budget', 0));
    IF public._budget_available() < r.amount_cents THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'budget_empty');
    END IF;

    INSERT INTO public.reward_budget_entries (period, kind, amount_cents, ref, note)
    VALUES (v_month, 'debit', r.amount_cents, 'earn-budget:' || v_ref, 'crédito: ' || r.code);
    INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
    VALUES (p_profile, r.amount_cents, 'Ganho: ' || r.label, v_ref);

    RETURN jsonb_build_object('granted', true, 'amount_cents', r.amount_cents, 'reason', 'granted');
END
$$;
REVOKE ALL ON FUNCTION public.grant_promo_earning(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- ── Saldo que a própria pessoa vê ────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_my_promo_credit()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_min integer := (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1);
    v_bal bigint;
    v_pending boolean;
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta' USING ERRCODE = '42501'; END IF;
    v_bal := public._promo_balance(v_uid);
    SELECT EXISTS (SELECT 1 FROM public.promo_cashouts WHERE profile_id = v_uid AND status = 'pending') INTO v_pending;
    RETURN jsonb_build_object('balance_cents', v_bal, 'cashout_min_cents', v_min,
                              'can_cashout', (v_bal >= v_min AND NOT v_pending), 'pending', v_pending);
END
$$;
REVOKE ALL ON FUNCTION public.get_my_promo_credit() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_promo_credit() TO authenticated;

-- ── Pedido de saque: a pessoa, logada, com saldo mínimo e sem outro pedido pendente ───────────────────────────────
CREATE OR REPLACE FUNCTION public.request_promo_cashout(p_pix_key text, p_pix_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_min integer;
    v_bal bigint;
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
    v_min := (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1);
    v_bal := public._promo_balance(v_uid);
    IF v_bal < v_min THEN
        RAISE EXCEPTION 'O saque libera a partir de R$ %', (v_min / 100)::text USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.promo_cashouts (id, profile_id, amount_cents, pix_key, pix_key_type)
    VALUES (v_id, v_uid, v_bal, btrim(p_pix_key), p_pix_type);
    INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
    VALUES (v_uid, -v_bal, 'Saque por Pix', 'cashout:' || v_id::text);

    RETURN jsonb_build_object('cashout_id', v_id, 'amount_cents', v_bal, 'status', 'pending');
END
$$;
REVOKE ALL ON FUNCTION public.request_promo_cashout(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_promo_cashout(text, text) TO authenticated;

-- ── Decisão do pagamento (o servidor, depois de pagar por Pix ou de recusar) ────────────────────────────────────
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
        -- Recusado: o saldo volta para a pessoa.
        INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
        VALUES (c.profile_id, c.amount_cents, 'Saque recusado: estorno', 'cashout_refund:' || p_id::text);
    END IF;
    RETURN jsonb_build_object('ok', true, 'status', p_status);
END
$$;
REVOKE ALL ON FUNCTION public.resolve_promo_cashout(uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;
