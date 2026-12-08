-- iUser: GATILHOS DO CRÉDITO PROMOCIONAL (cadastro, cliente novo, retenção) + atribuição de quem trouxe a pessoa
-- Depende de 20261130000226_credit_earnings.sql (grant_promo_earning, promo_cashouts, resolve_promo_cashout).
--
-- ATRIBUIÇÃO: a pessoa chega por um link de perfil, veículo, catálogo, QR ou produto com ?ref=<slug>&src=<origem>.
--   O app chama register_customer_source() já logado. Só é "cliente novo" quem: tem conta de até 30 dias, nunca
--   comprou nem andou de corrida concluída, e não é o próprio dono/motorista do link. Atribuição é ÚNICA por pessoa.
-- ATIVAÇÃO (cliente novo): a primeira compra paga (valor >= R$ 20) ou corrida concluída (>= R$ 20) com OUTRA pessoa
--   (o vendedor/motorista de quem trouxe NÃO pode ser o mesmo). Paga cliente_novo_ativacao.
-- RETENÇÃO: a segunda compra/corrida qualificada em até 30 dias da ativação paga cliente_novo_retencao.
-- CADASTRO: loja com todas as missões de cadastro feitas (cadastro_loja) e motorista com selfie, veículo com foto
--   e chave Pix (cadastro_motorista). Conferido pelo credit_earnings_tick() a cada 10 min.
-- Todo ganho passa por grant_promo_earning: respeita a regra ativa, a pausa e o ORÇAMENTO (sem dinheiro reservado, não concede).
-- Rollback: supabase/rollbacks/credit_triggers_rollback.sql

CREATE TABLE IF NOT EXISTS public.customer_attributions (
    profile_id     uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    referrer_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    src            text NOT NULL CHECK (src IN ('perfil', 'veiculo', 'catalogo', 'qr', 'cartao', 'produto', 'outro')),
    store_id       uuid REFERENCES public.stores(id) ON DELETE SET NULL,
    attributed_at  timestamptz NOT NULL DEFAULT now(),
    activated_at   timestamptz,
    activation_ref text,
    retained_at    timestamptz,
    CHECK (referrer_id <> profile_id)
);
CREATE INDEX IF NOT EXISTS customer_attributions_referrer_idx ON public.customer_attributions (referrer_id);
ALTER TABLE public.customer_attributions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_attributions FROM PUBLIC, anon, authenticated;

-- ── Atribuição: chamada pelo app logado, uma vez, quando a pessoa chega por um link com ?ref= ─────────────────────────
CREATE OR REPLACE FUNCTION public.register_customer_source(p_ref text, p_src text, p_store_slug text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_created timestamptz;
    v_referrer uuid;
    v_store uuid;
    v_src text := CASE WHEN p_src IN ('perfil', 'veiculo', 'catalogo', 'qr', 'cartao', 'produto') THEN p_src ELSE 'outro' END;
BEGIN
    IF v_uid IS NULL THEN RETURN jsonb_build_object('attributed', false, 'reason', 'not_logged'); END IF;
    IF p_ref IS NULL OR btrim(p_ref) = '' THEN RETURN jsonb_build_object('attributed', false, 'reason', 'no_ref'); END IF;
    IF EXISTS (SELECT 1 FROM public.customer_attributions WHERE profile_id = v_uid) THEN
        RETURN jsonb_build_object('attributed', false, 'reason', 'already');
    END IF;

    SELECT created_at INTO v_created FROM auth.users WHERE id = v_uid;
    IF v_created IS NULL OR v_created < now() - interval '30 days' THEN
        RETURN jsonb_build_object('attributed', false, 'reason', 'not_new');
    END IF;
    IF EXISTS (SELECT 1 FROM public.orders WHERE buyer_id = v_uid AND status = 'paid')
       OR EXISTS (SELECT 1 FROM public.ride_requests WHERE requester_id = v_uid AND status = 'completed') THEN
        RETURN jsonb_build_object('attributed', false, 'reason', 'not_new');
    END IF;

    -- quem trouxe: uma pessoa (perfil ou veículo) ou a dona de uma loja
    IF p_store_slug IS NOT NULL THEN
        SELECT s.id, s.owner_id INTO v_store, v_referrer FROM public.stores s
         WHERE s."storeSlug" = p_store_slug AND s.is_active;
    END IF;
    IF v_referrer IS NULL THEN
        SELECT p.id INTO v_referrer FROM public.profiles p
         WHERE p."profileSlug" = p_ref AND NOT COALESCE(p.is_blocked, false) LIMIT 1;
    END IF;
    IF v_referrer IS NULL THEN
        -- veículo: o link do veículo leva ao motorista dono dele
        SELECT dv.driver_id INTO v_referrer FROM public.driver_vehicles dv WHERE dv.vehicle_slug = p_ref LIMIT 1;
    END IF;
    IF v_referrer IS NULL THEN RETURN jsonb_build_object('attributed', false, 'reason', 'unknown_ref'); END IF;
    IF v_referrer = v_uid THEN RETURN jsonb_build_object('attributed', false, 'reason', 'self'); END IF;

    INSERT INTO public.customer_attributions (profile_id, referrer_id, src, store_id)
    VALUES (v_uid, v_referrer, v_src, v_store);
    RETURN jsonb_build_object('attributed', true, 'reason', 'ok');
END
$$;
REVOKE ALL ON FUNCTION public.register_customer_source(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_customer_source(text, text, text) TO authenticated;

-- ── Ativação e retenção: uma atividade qualificada de um cliente atribuído ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._credit_customer_activity(p_customer uuid, p_provider uuid, p_amount numeric, p_ref text, p_at timestamptz)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    a public.customer_attributions;
    g jsonb;
BEGIN
    SELECT * INTO a FROM public.customer_attributions WHERE profile_id = p_customer FOR UPDATE;
    IF NOT FOUND THEN RETURN; END IF;
    -- quem atendeu não pode ser quem trouxe (venda para si mesmo não conta)
    IF p_provider IS NOT NULL AND p_provider = a.referrer_id THEN RETURN; END IF;
    IF p_amount IS NULL OR p_amount < 20 THEN RETURN; END IF;
    IF a.retained_at IS NOT NULL OR p_ref IS NULL THEN RETURN; END IF;

    IF a.activated_at IS NULL THEN
        g := public.grant_promo_earning(a.referrer_id, 'cliente_novo_ativacao', p_customer::text || ':' || p_ref);
        IF COALESCE((g->>'granted')::boolean, false) THEN
            UPDATE public.customer_attributions SET activated_at = p_at, activation_ref = p_ref WHERE profile_id = p_customer;
        END IF;
    ELSIF a.activation_ref <> p_ref AND p_at <= a.activated_at + interval '30 days' THEN
        g := public.grant_promo_earning(a.referrer_id, 'cliente_novo_retencao', p_customer::text || ':' || p_ref);
        IF COALESCE((g->>'granted')::boolean, false) THEN
            UPDATE public.customer_attributions SET retained_at = p_at WHERE profile_id = p_customer;
        END IF;
    END IF;
END
$$;
REVOKE ALL ON FUNCTION public._credit_customer_activity(uuid, uuid, numeric, text, timestamptz) FROM PUBLIC, anon, authenticated;

-- Pedido de loja pago: o vendedor (dona da loja) é o "outro" que atende
CREATE OR REPLACE FUNCTION public._credit_on_order_paid()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_owner uuid;
BEGIN
    IF NEW.buyer_id IS NULL THEN RETURN NEW; END IF;
    SELECT owner_id INTO v_owner FROM public.stores WHERE id = NEW.store_id;
    PERFORM public._credit_customer_activity(NEW.buyer_id, v_owner, NEW.total_amount, NEW.id::text, COALESCE(NEW.updated_at, now()));
    RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS trg_credit_on_order_paid ON public.orders;
CREATE TRIGGER trg_credit_on_order_paid
    AFTER UPDATE OF status ON public.orders
    FOR EACH ROW
    WHEN (NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid')
    EXECUTE FUNCTION public._credit_on_order_paid();

-- Corrida concluída: o motorista é o "outro"
CREATE OR REPLACE FUNCTION public._credit_on_ride_completed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF NEW.requester_id IS NULL THEN RETURN NEW; END IF;
    PERFORM public._credit_customer_activity(NEW.requester_id, NEW.driver_id,
        COALESCE(NEW.agreed_price, NEW.offered_price), NEW.id::text, now());
    RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS trg_credit_on_ride_completed ON public.ride_requests;
CREATE TRIGGER trg_credit_on_ride_completed
    AFTER UPDATE OF status ON public.ride_requests
    FOR EACH ROW
    WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM 'completed')
    EXECUTE FUNCTION public._credit_on_ride_completed();

-- ── Cadastro completo: a cada 10 min (pg_cron) ────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.credit_earnings_tick()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    s record;
    d record;
    n integer := 0;
    g jsonb;
BEGIN
    -- loja: todas as missões de cadastro (once) que se aplicam estão feitas
    FOR s IN
        SELECT st.id, st.owner_id FROM public.stores st
         WHERE st.is_active AND st.owner_id IS NOT NULL
           AND EXISTS (SELECT 1 FROM public.store_missions m WHERE m.is_active AND m.kind = 'once')
           AND NOT EXISTS (
               SELECT 1 FROM public._store_mission_status(st.id) ms
                WHERE ms.kind = 'once' AND ms.applies AND NOT ms.done)
    LOOP
        g := public.grant_promo_earning(s.owner_id, 'cadastro_loja', s.id::text);
        IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
    END LOOP;

    -- motorista: selfie, veículo com foto e chave Pix
    FOR d IN
        SELECT dv.driver_id FROM public.driver_vehicles dv
         WHERE dv.driver_id IS NOT NULL
           AND btrim(COALESCE(dv.driver_photo_url, '')) <> ''
           AND btrim(COALESCE(dv.car_photo_url, '')) <> ''
           AND EXISTS (SELECT 1 FROM public.driver_payout_keys k WHERE k.driver_id = dv.driver_id AND btrim(k.pix_key) <> '')
        GROUP BY dv.driver_id
    LOOP
        g := public.grant_promo_earning(d.driver_id, 'cadastro_motorista', d.driver_id::text);
        IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
    END LOOP;
    RETURN n;
END
$$;
REVOKE ALL ON FUNCTION public.credit_earnings_tick() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.schedule('credit-earnings-tick', '*/10 * * * *', 'select public.credit_earnings_tick();');
    END IF;
END $$;

-- ── Admin: salvar configurações (pausa, mínimo do saque, valor de cada regra), com auditoria ─────────────────────
CREATE OR REPLACE FUNCTION public.admin_credit_save(p_admin uuid, p_enabled boolean, p_cashout_min_cents integer, p_rules jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    old_min integer;
    rule record;
BEGIN
    IF p_cashout_min_cents < 1000 THEN RAISE EXCEPTION 'O saque mínimo é de pelo menos R$ 10' USING ERRCODE = '22023'; END IF;
    SELECT cashout_min_cents INTO old_min FROM public.credit_settings WHERE id = 1 FOR UPDATE;
    UPDATE public.credit_settings SET enabled = p_enabled, cashout_min_cents = p_cashout_min_cents, updated_at = now() WHERE id = 1;
    IF old_min IS DISTINCT FROM p_cashout_min_cents THEN
        INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
        VALUES ('credit', 'cashout_min_cents', to_jsonb(old_min), to_jsonb(p_cashout_min_cents), p_admin);
    END IF;
    FOR rule IN SELECT * FROM jsonb_to_recordset(COALESCE(p_rules, '[]'::jsonb)) AS x(code text, amount_cents int, is_active boolean)
    LOOP
        IF rule.amount_cents IS NOT NULL AND rule.amount_cents > 0 THEN
            UPDATE public.credit_earning_rules r
               SET amount_cents = rule.amount_cents, is_active = COALESCE(rule.is_active, r.is_active), updated_at = now()
             WHERE r.code = rule.code AND (r.amount_cents IS DISTINCT FROM rule.amount_cents OR r.is_active IS DISTINCT FROM COALESCE(rule.is_active, r.is_active));
            IF FOUND THEN
                INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
                VALUES ('credit', 'rule:' || rule.code, NULL, jsonb_build_object('amount_cents', rule.amount_cents, 'is_active', rule.is_active), p_admin);
            END IF;
        END IF;
    END LOOP;
    RETURN jsonb_build_object('ok', true);
END
$$;
REVOKE ALL ON FUNCTION public.admin_credit_save(uuid, boolean, integer, jsonb) FROM PUBLIC, anon, authenticated;
