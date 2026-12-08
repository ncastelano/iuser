-- iUser: PROGRAMA DE CRÉDITO PROMOCIONAL (decisão do dono, 07/12/2026)
-- Depende de 20261130000226 (grant_promo_earning, credit_earning_rules) e 20261130000227 (atribuição, gatilhos, tick).
--
-- O QUE PAGA (todos R$ por evento, uma vez por pessoa/loja conforme a regra; dedupe pela referência):
--   • pessoa_indicada     : quem indicou (perfil.upline_id) recebe quando a pessoa indicada tem cadastro completo
--                           (nome + foto), fez a 1ª compra paga ou corrida concluída E cumpriu 2 de 4 missões:
--                           descrição no perfil, seguir 3 perfis/lojas, avaliar compra ou serviço, publicar um Flash.
--   • motorista_indicado  : quem indicou recebe quando a pessoa indicada conclui uma corrida com veículo "aprovado"
--                           (selfie + foto do carro + chave Pix, o mesmo critério de cadastro_motorista).
--   • servico_indicado    : quem indicou recebe na 1ª contratação confirmada do serviço da pessoa indicada
--                           (agendamento confirmado ou concluído, com entrada paga quando a loja pede entrada).
--   • loja_indicada       : quem indicou o DONO recebe quando a loja dele completa o cadastro e faz a 1ª venda.
--   • loja_primeira_venda : a própria loja recebe no 1º pedido pago pelo iUser.
--   • marco_vendas_10/50/100 : a loja recebe ao chegar em 10, 50 e 100 pedidos pagos (uma vez cada).
--   • cliente_trazido     : (B2) 1ª compra ou corrida de cliente novo que chegou pelo link/QR de uma pessoa OU de uma loja
--                           paga R$ 2 a quem trouxe, uma vez por cliente. Substitui as duas parcelas antigas
--                           (cliente_novo_ativacao e cliente_novo_retencao ficam DESLIGADAS, não apagadas).
--
-- TETO MENSAL: nenhuma pessoa ganha mais que credit_settings.monthly_cap_cents por mês (padrão R$ 300, mês do
--   calendário em America/Porto_Velho). Passou do teto: paga só o que cabe ('partial_cap'); estourado: nada ('monthly_cap').
--   O teto vale para TODO o crédito de ação (todas as regras somadas). Não acumula para o mês seguinte.
--
-- RETROATIVO: indicação de pessoa e de loja, primeira venda e marcos de vendas valem para o que já existe no banco.
--   cliente_trazido vale só a partir do lançamento (a atribuição começou agora). Ver o SELECT no fim da migração.
-- Quando uma regra não pode pagar (orçamento vazio ou teto), NADA é gravado: o job das 10 min tenta de novo depois.
-- Rollback: supabase/rollbacks/credit_programs_rollback.sql

-- ── Teto mensal por pessoa (uma linha de configuração) ───────────────────────────────────────────────────────────
ALTER TABLE public.credit_settings
    ADD COLUMN IF NOT EXISTS monthly_cap_cents integer NOT NULL DEFAULT 30000 CHECK (monthly_cap_cents >= 1000);

-- ── Regras ────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Valores em centavos. once_per_profile = false: o "uma vez" de cada regra é a referência (ex.: id da loja), não a pessoa.
UPDATE public.credit_earning_rules SET is_active = false, updated_at = now()
 WHERE code IN ('cliente_novo_ativacao', 'cliente_novo_retencao');

INSERT INTO public.credit_earning_rules (code, label, amount_cents, once_per_profile, sort_order) VALUES
    ('cliente_trazido',      'Cliente trazido: primeira compra ou corrida',           200, false, 40),
    ('pessoa_indicada',      'Pessoa indicada: cadastro, 1ª compra e 2 missões',      200, false, 50),
    ('motorista_indicado',   'Motorista indicado: 1ª corrida com veículo aprovado',   200, false, 51),
    ('servico_indicado',     'Serviço indicado: 1ª contratação paga',                 200, false, 52),
    ('loja_indicada',        'Loja indicada: cadastro completo e 1ª venda',           200, false, 53),
    ('loja_primeira_venda',  'Primeira venda da loja pelo iUser',                     500, false, 54),
    ('marco_vendas_10',      'Marco: 10 pedidos pagos na loja',                       200, false, 55),
    ('marco_vendas_50',      'Marco: 50 pedidos pagos na loja',                       500, false, 56),
    ('marco_vendas_100',     'Marco: 100 pedidos pagos na loja',                     1000, false, 57)
ON CONFLICT (code) DO NOTHING;

-- ── Ganho: agora com TETO MENSAL (substitui a versão da 226; mesma assinatura e mesmo retorno) ───────────────────────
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
    v_cap    integer;
    v_earned bigint;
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
    -- Mesma regra, mesma pessoa, mesma referência: uma vez só.
    IF EXISTS (SELECT 1 FROM public.promo_credit_ledger WHERE ref = v_ref) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'duplicate');
    END IF;
    -- Regra que vale uma vez por pessoa (cadastro): confere pelo prefixo exato (left, não LIKE: '_' é curinga).
    IF r.once_per_profile AND EXISTS (
        SELECT 1 FROM public.promo_credit_ledger
         WHERE profile_id = p_profile AND left(ref, length(v_prefix)) = v_prefix
    ) THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'already_granted');
    END IF;

    -- Trava única do orçamento e do teto: duas concessões simultâneas não passam juntas do limite.
    PERFORM pg_advisory_xact_lock(hashtextextended('credit_budget', 0));

    -- TETO MENSAL: soma só o que foi GANHO por ação neste mês (estornos e saques ficam de fora).
    SELECT monthly_cap_cents INTO v_cap FROM public.credit_settings WHERE id = 1;
    SELECT COALESCE(SUM(amount_cents), 0) INTO v_earned
      FROM public.promo_credit_ledger
     WHERE profile_id = p_profile AND amount_cents > 0 AND left(ref, 5) = 'earn:' AND created_at >= v_mes_ini;
    IF v_earned >= v_cap THEN
        RETURN jsonb_build_object('granted', false, 'reason', 'monthly_cap');
    END IF;
    v_amount := LEAST(r.amount_cents, v_cap - v_earned::integer);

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

-- ── Ativação de cliente trazido (B2): UMA regra para pessoa e loja, sem retenção ───────────────────────────────────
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
    IF a.activated_at IS NOT NULL OR p_ref IS NULL THEN RETURN; END IF;

    g := public.grant_promo_earning(a.referrer_id, 'cliente_trazido', p_customer::text);
    IF COALESCE((g->>'granted')::boolean, false) THEN
        UPDATE public.customer_attributions SET activated_at = p_at, activation_ref = p_ref WHERE profile_id = p_customer;
    END IF;
END
$$;
REVOKE ALL ON FUNCTION public._credit_customer_activity(uuid, uuid, numeric, text, timestamptz) FROM PUBLIC, anon, authenticated;

-- ── Condições reutilizadas pelo job ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._cadastro_pessoa_completo(p uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT EXISTS (SELECT 1 FROM public.profiles pr
                    WHERE pr.id = p AND btrim(COALESCE(pr.name, '')) <> '' AND btrim(COALESCE(pr.avatar_url, '')) <> '');
$$;

CREATE OR REPLACE FUNCTION public._pessoa_comprou_ou_correu(p uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT EXISTS (SELECT 1 FROM public.orders o WHERE o.buyer_id = p AND o.status = 'paid')
        OR EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.requester_id = p AND r.status = 'completed');
$$;

-- Quantas das 4 missões opcionais a pessoa já cumpriu (0 a 4).
CREATE OR REPLACE FUNCTION public._pessoa_missoes(p uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT (CASE WHEN EXISTS (SELECT 1 FROM public.profiles pr
                               WHERE pr.id = p AND (btrim(COALESCE(pr.bio, '')) <> '' OR btrim(COALESCE(pr.description, '')) <> ''))
                 THEN 1 ELSE 0 END)
         + (CASE WHEN (SELECT count(*) FROM public.follows f WHERE f.follower_id = p) >= 3 THEN 1 ELSE 0 END)
         + (CASE WHEN EXISTS (SELECT 1 FROM public.product_reviews pv WHERE pv.profile_id = p)
                   OR EXISTS (SELECT 1 FROM public.appointment_reviews ar WHERE ar.reviewer_id = p)
                 THEN 1 ELSE 0 END)
         + (CASE WHEN EXISTS (SELECT 1 FROM public.flashes fl WHERE fl.author_id = p) THEN 1 ELSE 0 END);
$$;

-- Veículo "aprovado" = o mesmo critério de cadastro_motorista (selfie + foto do carro + chave Pix).
CREATE OR REPLACE FUNCTION public._motorista_aprovado(p uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.driver_vehicles dv
         WHERE dv.driver_id = p
           AND btrim(COALESCE(dv.driver_photo_url, '')) <> ''
           AND btrim(COALESCE(dv.car_photo_url, '')) <> ''
           AND EXISTS (SELECT 1 FROM public.driver_payout_keys k WHERE k.driver_id = p AND btrim(k.pix_key) <> '')
    );
$$;

REVOKE ALL ON FUNCTION public._cadastro_pessoa_completo(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._pessoa_comprou_ou_correu(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._pessoa_missoes(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._motorista_aprovado(uuid) FROM PUBLIC, anon, authenticated;

-- ── Job: cadastro + marcos + indicações (a cada 10 min; idempotente, o dedupe está em grant_promo_earning) ────────────
CREATE OR REPLACE FUNCTION public.credit_earnings_tick()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    s record;
    d record;
    x record;
    n integer := 0;
    g jsonb;
    v_paid integer;
    v_cadastro_ok boolean;
BEGIN
    -- LOJA: cadastro, 1ª venda, marcos e indicação do dono
    FOR s IN
        SELECT st.id, st.owner_id FROM public.stores st
         WHERE st.is_active AND st.owner_id IS NOT NULL
    LOOP
        v_cadastro_ok := EXISTS (SELECT 1 FROM public.store_missions m WHERE m.is_active AND m.kind = 'once')
            AND NOT EXISTS (SELECT 1 FROM public._store_mission_status(s.id) ms
                             WHERE ms.kind = 'once' AND ms.applies AND NOT ms.done);
        IF v_cadastro_ok THEN
            g := public.grant_promo_earning(s.owner_id, 'cadastro_loja', s.id::text);
            IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
        END IF;

        SELECT count(*) INTO v_paid FROM public.orders o WHERE o.store_id = s.id AND o.status = 'paid';
        IF v_paid >= 1 THEN
            g := public.grant_promo_earning(s.owner_id, 'loja_primeira_venda', s.id::text);
            IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
        END IF;
        IF v_paid >= 10 THEN
            g := public.grant_promo_earning(s.owner_id, 'marco_vendas_10', s.id::text);
            IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
        END IF;
        IF v_paid >= 50 THEN
            g := public.grant_promo_earning(s.owner_id, 'marco_vendas_50', s.id::text);
            IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
        END IF;
        IF v_paid >= 100 THEN
            g := public.grant_promo_earning(s.owner_id, 'marco_vendas_100', s.id::text);
            IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
        END IF;

        -- loja indicada: o dono foi indicado, a loja está com o cadastro completo e já vendeu
        IF v_cadastro_ok AND v_paid >= 1 THEN
            FOR x IN SELECT pr.upline_id FROM public.profiles pr
                      WHERE pr.id = s.owner_id AND pr.upline_id IS NOT NULL AND pr.upline_id <> s.owner_id
            LOOP
                g := public.grant_promo_earning(x.upline_id, 'loja_indicada', s.id::text);
                IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
            END LOOP;
        END IF;
    END LOOP;

    -- PESSOA: cadastro de motorista (já existia)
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

    -- PESSOA INDICADA: cadastro + 1ª compra/corrida + 2 missões (pessoa indicada, quem indicou recebe)
    FOR x IN
        SELECT pr.id, pr.upline_id FROM public.profiles pr
         WHERE pr.upline_id IS NOT NULL AND pr.upline_id <> pr.id
           AND public._cadastro_pessoa_completo(pr.id)
           AND public._pessoa_comprou_ou_correu(pr.id)
           AND public._pessoa_missoes(pr.id) >= 2
    LOOP
        g := public.grant_promo_earning(x.upline_id, 'pessoa_indicada', x.id::text);
        IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
    END LOOP;

    -- MOTORISTA INDICADO: corrida concluída com veículo aprovado
    FOR x IN
        SELECT pr.id, pr.upline_id FROM public.profiles pr
         WHERE pr.upline_id IS NOT NULL AND pr.upline_id <> pr.id
           AND public._motorista_aprovado(pr.id)
           AND EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.driver_id = pr.id AND r.status = 'completed')
    LOOP
        g := public.grant_promo_earning(x.upline_id, 'motorista_indicado', x.id::text);
        IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
    END LOOP;

    -- SERVIÇO INDICADO: 1ª contratação confirmada (entrada paga quando a loja pede entrada)
    FOR x IN
        SELECT pr.id, pr.upline_id FROM public.profiles pr
         WHERE pr.upline_id IS NOT NULL AND pr.upline_id <> pr.id
           AND EXISTS (SELECT 1 FROM public.appointments a
                        WHERE a.provider_profile_id = pr.id
                          AND a.status::text IN ('confirmed', 'completed')
                          AND a.deposit_status IN ('none', 'paid'))
    LOOP
        g := public.grant_promo_earning(x.upline_id, 'servico_indicado', x.id::text);
        IF COALESCE((g->>'granted')::boolean, false) THEN n := n + 1; END IF;
    END LOOP;

    RETURN n;
END
$$;
REVOKE ALL ON FUNCTION public.credit_earnings_tick() FROM PUBLIC, anon, authenticated;

-- ── Admin: teto mensal (com auditoria). A tela de crédito promocional ainda não mostra este campo. ───────────────────
CREATE OR REPLACE FUNCTION public.admin_credit_save_cap(p_admin uuid, p_monthly_cap_cents integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    old_cap integer;
BEGIN
    IF p_monthly_cap_cents IS NULL OR p_monthly_cap_cents < 1000 THEN
        RAISE EXCEPTION 'O teto mensal é de pelo menos R$ 10' USING ERRCODE = '22023';
    END IF;
    SELECT monthly_cap_cents INTO old_cap FROM public.credit_settings WHERE id = 1 FOR UPDATE;
    UPDATE public.credit_settings SET monthly_cap_cents = p_monthly_cap_cents, updated_at = now() WHERE id = 1;
    IF old_cap IS DISTINCT FROM p_monthly_cap_cents THEN
        INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
        VALUES ('credit', 'monthly_cap_cents', to_jsonb(old_cap), to_jsonb(p_monthly_cap_cents), p_admin);
    END IF;
    RETURN jsonb_build_object('ok', true, 'monthly_cap_cents', p_monthly_cap_cents);
END
$$;
REVOKE ALL ON FUNCTION public.admin_credit_save_cap(uuid, integer) FROM PUBLIC, anon, authenticated;

-- ── RETROATIVO: roda o job uma vez agora. Pelo que já existe no banco (lojas com pedidos, pessoas indicadas, ...).
-- Se o orçamento acabar antes, o que faltou é pago nas próximas rodadas (cada 10 min) — nada se perde nem se duplica.
SELECT public.credit_earnings_tick();
