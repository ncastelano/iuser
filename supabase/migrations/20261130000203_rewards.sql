-- iUser Conquistas, etapa 8 — RECOMPENSAS, ORÇAMENTO, CRÉDITOS PROMOCIONAIS e RESGATES
--
-- Quem paga as recompensas é o DONO DO IUSER (decisão de 01/12/2026). Por isso:
--   • ORÇAMENTO (reward_budget_entries): o dono lança quanto põe por período (crédito). Cada resgate com custo DEBITA do saldo.
--     Sem saldo, o resgate é recusado. Nada sai de conta de pessoa nenhuma: é um controle interno do dono.
--   • CRÉDITOS PROMOCIONAIS (promo_credit_ledger): saldo próprio, separado de qualquer dinheiro real. Não tem saque, não tem
--     transferência, não entra em wallet_transactions. Só lançamentos append-only, sem chave de quem concedeu além do admin.
--   • TIPOS DE RECOMPENSA: 'credito' (vira saldo promocional, custo = valor), 'conquista' (dá uma conquista do catálogo, custo 0)
--     e 'fisico' (camiseta, boné, ferramenta...: gera um resgate pedido, custo debitado na hora do pedido; o dono entrega e marca).
--   • ESTOQUE e VALIDADE e ELEGIBILIDADE (conquista exigida ou trilha com XP mínimo) são conferidos DENTRO da função de resgate,
--     com trava (FOR UPDATE + advisory lock), para não haver resgate duplicado nem estouro de estoque/orçamento.
--   • Recompensa física cancelada pelo dono devolve o custo ao orçamento.
-- Rollback: supabase/rollbacks/rewards_rollback.sql

-- Origem "reward" nas conquistas (o resgate pode dar uma conquista do catálogo).
ALTER TABLE public.profile_achievements DROP CONSTRAINT IF EXISTS profile_achievements_source_check;
ALTER TABLE public.profile_achievements ADD CONSTRAINT profile_achievements_source_check CHECK (source IN ('rule', 'admin', 'reward'));

CREATE TABLE IF NOT EXISTS public.reward_settings (
    id         integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
    enabled    boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.reward_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.reward_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reward_settings FROM PUBLIC, anon, authenticated;

-- Orçamento: crédito (o dono põe) e débito (resgate). Append-only: correção = novo lançamento.
CREATE TABLE IF NOT EXISTS public.reward_budget_entries (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    period       text NOT NULL CHECK (period ~ '^[0-9]{4}-[0-9]{2}$'),
    kind         text NOT NULL CHECK (kind IN ('credit', 'debit', 'refund')),
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    ref          text UNIQUE,
    note         text,
    created_by   uuid,
    created_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.reward_budget_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reward_budget_entries FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.rewards (
    code                 text PRIMARY KEY CHECK (code ~ '^[a-z0-9-]{3,40}$'),
    kind                 text NOT NULL CHECK (kind IN ('credito', 'conquista', 'fisico')),
    name                 text NOT NULL,
    description          text,
    icon                 text NOT NULL DEFAULT 'gift',
    color                text NOT NULL DEFAULT '#f97316',
    value_cents          integer NOT NULL DEFAULT 0 CHECK (value_cents >= 0),
    cost_cents           integer NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
    grants_achievement   text REFERENCES public.achievements(code) ON UPDATE CASCADE,
    requires_achievement text REFERENCES public.achievements(code) ON UPDATE CASCADE,
    requires_track       text REFERENCES public.xp_tracks(code) ON UPDATE CASCADE,
    requires_min_xp      integer CHECK (requires_min_xp IS NULL OR requires_min_xp >= 0),
    stock                integer CHECK (stock IS NULL OR stock >= 0),
    stock_used           integer NOT NULL DEFAULT 0 CHECK (stock_used >= 0),
    one_per_person       boolean NOT NULL DEFAULT true,
    valid_until          timestamptz,
    is_active            boolean NOT NULL DEFAULT true,
    sort_order           integer NOT NULL DEFAULT 0,
    updated_at           timestamptz NOT NULL DEFAULT now(),
    CHECK ((kind = 'credito' AND value_cents > 0) OR kind <> 'credito'),
    CHECK ((kind = 'conquista' AND grants_achievement IS NOT NULL) OR kind <> 'conquista'),
    CHECK ((requires_track IS NULL) = (requires_min_xp IS NULL)),
    CHECK (stock IS NULL OR stock_used <= stock)
);
ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rewards FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.rewards TO anon, authenticated;
DROP POLICY IF EXISTS rewards_read ON public.rewards;
CREATE POLICY rewards_read ON public.rewards FOR SELECT TO anon, authenticated USING (is_active);

-- Créditos promocionais: lançamentos (positivo = recebeu, negativo = usou). Sem saque, sem transferência.
CREATE TABLE IF NOT EXISTS public.promo_credit_ledger (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount_cents integer NOT NULL CHECK (amount_cents <> 0),
    reason       text NOT NULL,
    ref          text UNIQUE,
    created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS promo_credit_ledger_profile_idx ON public.promo_credit_ledger (profile_id);
ALTER TABLE public.promo_credit_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promo_credit_ledger FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.reward_redemptions (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reward_code text NOT NULL REFERENCES public.rewards(code) ON UPDATE CASCADE,
    kind        text NOT NULL,
    status      text NOT NULL CHECK (status IN ('done', 'requested', 'delivered', 'cancelled')),
    cost_cents  integer NOT NULL DEFAULT 0 CHECK (cost_cents >= 0),
    created_at  timestamptz NOT NULL DEFAULT now(),
    decided_by  uuid,
    delivered_at timestamptz
);
CREATE INDEX IF NOT EXISTS reward_redemptions_profile_idx ON public.reward_redemptions (profile_id, reward_code);
ALTER TABLE public.reward_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reward_redemptions FROM PUBLIC, anon, authenticated;

-- ── Saldos ───────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._budget_available()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT COALESCE(sum(CASE WHEN kind = 'credit' THEN amount_cents WHEN kind = 'refund' THEN amount_cents ELSE -amount_cents END), 0)
      FROM public.reward_budget_entries
$$;

CREATE OR REPLACE FUNCTION public._promo_balance(p_profile uuid)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$ SELECT COALESCE(sum(amount_cents), 0) FROM public.promo_credit_ledger WHERE profile_id = p_profile $$;

-- ── Resgate (a única porta): confere tudo sob trava ────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.redeem_reward(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    r public.rewards;
    v_xp integer;
    v_done integer;
    v_red uuid;
    v_month text := to_char(now() AT TIME ZONE 'America/Porto_Velho', 'YYYY-MM');
BEGIN
    IF v_uid IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para resgatar' USING ERRCODE = '42501'; END IF;
    IF NOT COALESCE((SELECT enabled FROM public.reward_settings WHERE id = 1), true) THEN
        RAISE EXCEPTION 'As recompensas estão pausadas agora' USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('rewards', 0));
    SELECT * INTO r FROM public.rewards WHERE code = p_code AND is_active FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Essa recompensa não está disponível' USING ERRCODE = 'P0002'; END IF;
    IF r.valid_until IS NOT NULL AND now() > r.valid_until THEN RAISE EXCEPTION 'Essa recompensa já encerrou' USING ERRCODE = '22023'; END IF;
    IF r.stock IS NOT NULL AND r.stock_used >= r.stock THEN RAISE EXCEPTION 'Acabou o estoque desta recompensa' USING ERRCODE = '22023'; END IF;
    IF r.one_per_person AND EXISTS (SELECT 1 FROM public.reward_redemptions WHERE profile_id = v_uid AND reward_code = r.code AND status <> 'cancelled') THEN
        RAISE EXCEPTION 'Você já resgatou essa recompensa' USING ERRCODE = '22023';
    END IF;
    IF r.requires_achievement IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profile_achievements WHERE profile_id = v_uid AND code = r.requires_achievement) THEN
        RAISE EXCEPTION 'Você ainda não tem a conquista exigida' USING ERRCODE = '42501';
    END IF;
    IF r.requires_track IS NOT NULL THEN
        SELECT COALESCE(total, 0) INTO v_xp FROM public.profile_track_points WHERE profile_id = v_uid AND track = r.requires_track;
        IF COALESCE(v_xp, 0) < r.requires_min_xp THEN RAISE EXCEPTION 'Você ainda não chegou ao XP exigido' USING ERRCODE = '42501'; END IF;
    END IF;
    IF r.cost_cents > 0 AND public._budget_available() < r.cost_cents THEN
        RAISE EXCEPTION 'O orçamento de recompensas deste período acabou' USING ERRCODE = '22023';
    END IF;

    IF r.cost_cents > 0 THEN
        INSERT INTO public.reward_budget_entries (period, kind, amount_cents, ref, note)
        VALUES (v_month, 'debit', r.cost_cents, 'resgate:' || r.code || ':' || v_uid::text || ':' || extract(epoch FROM clock_timestamp())::bigint, 'resgate ' || r.code);
    END IF;
    IF r.stock IS NOT NULL THEN UPDATE public.rewards SET stock_used = stock_used + 1, updated_at = now() WHERE code = r.code; END IF;

    IF r.kind = 'credito' THEN
        INSERT INTO public.promo_credit_ledger (profile_id, amount_cents, reason, ref)
        VALUES (v_uid, r.value_cents, 'Recompensa: ' || r.name, 'reward:' || r.code || ':' || v_uid::text);
        INSERT INTO public.reward_redemptions (profile_id, reward_code, kind, status, cost_cents) VALUES (v_uid, r.code, r.kind, 'done', r.cost_cents)
        RETURNING id INTO v_red;
    ELSIF r.kind = 'conquista' THEN
        INSERT INTO public.profile_achievements (profile_id, code, source, granted_by) VALUES (v_uid, r.grants_achievement, 'reward', NULL)
        ON CONFLICT (profile_id, code) DO NOTHING;
        INSERT INTO public.reward_redemptions (profile_id, reward_code, kind, status, cost_cents) VALUES (v_uid, r.code, r.kind, 'done', r.cost_cents)
        RETURNING id INTO v_red;
    ELSE
        INSERT INTO public.reward_redemptions (profile_id, reward_code, kind, status, cost_cents) VALUES (v_uid, r.code, r.kind, 'requested', r.cost_cents)
        RETURNING id INTO v_red;
    END IF;
    RETURN jsonb_build_object('redemption_id', v_red, 'kind', r.kind, 'status', CASE WHEN r.kind = 'fisico' THEN 'requested' ELSE 'done' END);
END
$$;

-- Minhas recompensas: o saldo promocional, o que está disponível e o que já resgatei.
CREATE OR REPLACE FUNCTION public.my_rewards()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE jsonb_build_object(
        'promo_balance_cents', public._promo_balance(auth.uid()),
        'catalog', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', r.code, 'kind', r.kind, 'name', r.name, 'description', r.description,
                              'icon', r.icon, 'color', r.color, 'value_cents', r.value_cents, 'cost_cents', r.cost_cents,
                              'stock_left', CASE WHEN r.stock IS NULL THEN NULL ELSE r.stock - r.stock_used END,
                              'valid_until', r.valid_until, 'requires_achievement', r.requires_achievement,
                              'requires_track', r.requires_track, 'requires_min_xp', r.requires_min_xp,
                              'redeemed', EXISTS (SELECT 1 FROM public.reward_redemptions x WHERE x.profile_id = auth.uid() AND x.reward_code = r.code AND x.status <> 'cancelled'))
                              ORDER BY r.sort_order)
                              FROM public.rewards r WHERE r.is_active), '[]'::jsonb),
        'history', COALESCE((SELECT jsonb_agg(jsonb_build_object('reward_code', x.reward_code, 'kind', x.kind, 'status', x.status, 'created_at', x.created_at)
                              ORDER BY x.created_at DESC)
                              FROM (SELECT * FROM public.reward_redemptions WHERE profile_id = auth.uid() ORDER BY created_at DESC LIMIT 30) x), '[]'::jsonb)
    ) END
$$;

-- ── Administrador (só o serviço; cada mudança é auditada) ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_reward_overview()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'enabled', COALESCE((SELECT enabled FROM public.reward_settings WHERE id = 1), true),
        'budget_available_cents', public._budget_available(),
        'budget', COALESCE((SELECT jsonb_agg(jsonb_build_object('period', b.period, 'kind', b.kind, 'amount_cents', b.amount_cents, 'note', b.note, 'created_at', b.created_at)
                              ORDER BY b.created_at DESC) FROM (SELECT * FROM public.reward_budget_entries ORDER BY created_at DESC LIMIT 30) b), '[]'::jsonb),
        'rewards', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', r.code, 'kind', r.kind, 'name', r.name, 'description', r.description,
                              'value_cents', r.value_cents, 'cost_cents', r.cost_cents, 'grants_achievement', r.grants_achievement,
                              'requires_achievement', r.requires_achievement, 'requires_track', r.requires_track, 'requires_min_xp', r.requires_min_xp,
                              'stock', r.stock, 'stock_used', r.stock_used, 'one_per_person', r.one_per_person, 'valid_until', r.valid_until,
                              'is_active', r.is_active, 'sort_order', r.sort_order) ORDER BY r.sort_order) FROM public.rewards r), '[]'::jsonb),
        'redemptions', COALESCE((SELECT jsonb_agg(x ORDER BY x->>'created_at' DESC) FROM (
                          SELECT jsonb_build_object('id', rr.id, 'profile', p."profileSlug", 'reward_code', rr.reward_code, 'kind', rr.kind,
                                 'status', rr.status, 'cost_cents', rr.cost_cents, 'created_at', rr.created_at) AS x
                            FROM public.reward_redemptions rr JOIN public.profiles p ON p.id = rr.profile_id
                           ORDER BY rr.created_at DESC LIMIT 50) s), '[]'::jsonb)
    )
$$;

CREATE OR REPLACE FUNCTION public.admin_budget_add(p_admin uuid, p_period text, p_amount_cents integer, p_note text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    IF p_period IS NULL OR p_period !~ '^[0-9]{4}-[0-9]{2}$' THEN RAISE EXCEPTION 'Período inválido (AAAA-MM)' USING ERRCODE = '22023'; END IF;
    IF p_amount_cents IS NULL OR p_amount_cents <= 0 OR p_amount_cents > 100000000 THEN RAISE EXCEPTION 'Valor inválido' USING ERRCODE = '22023'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('rewards', 0));
    INSERT INTO public.reward_budget_entries (period, kind, amount_cents, note, created_by)
    VALUES (p_period, 'credit', p_amount_cents, left(COALESCE(p_note, 'Orçamento do dono'), 200), p_admin);
    INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
    VALUES ('conquistas', 'reward_budget_add:' || p_period, NULL, jsonb_build_object('amount_cents', p_amount_cents), p_admin);
END
$$;

CREATE OR REPLACE FUNCTION public.admin_reward_upsert(p_admin uuid, p_code text, p_data jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_exists boolean;
BEGIN
    SELECT EXISTS (SELECT 1 FROM public.rewards WHERE code = p_code) INTO v_exists;
    IF v_exists THEN
        UPDATE public.rewards SET
            name = COALESCE(p_data->>'name', name),
            description = CASE WHEN p_data ? 'description' THEN p_data->>'description' ELSE description END,
            value_cents = COALESCE((p_data->>'value_cents')::integer, value_cents),
            cost_cents = COALESCE((p_data->>'cost_cents')::integer, cost_cents),
            stock = CASE WHEN p_data ? 'stock' THEN NULLIF(p_data->>'stock', '')::integer ELSE stock END,
            valid_until = CASE WHEN p_data ? 'valid_until' THEN NULLIF(p_data->>'valid_until', '')::timestamptz ELSE valid_until END,
            is_active = COALESCE((p_data->>'is_active')::boolean, is_active),
            one_per_person = COALESCE((p_data->>'one_per_person')::boolean, one_per_person),
            updated_at = now()
         WHERE code = p_code;
    ELSE
        INSERT INTO public.rewards (code, kind, name, description, value_cents, cost_cents, grants_achievement, requires_achievement,
                                    requires_track, requires_min_xp, stock, valid_until, is_active, one_per_person)
        VALUES (p_code, p_data->>'kind', p_data->>'name', p_data->>'description',
                COALESCE((p_data->>'value_cents')::integer, 0), COALESCE((p_data->>'cost_cents')::integer, 0),
                NULLIF(p_data->>'grants_achievement', ''), NULLIF(p_data->>'requires_achievement', ''),
                NULLIF(p_data->>'requires_track', ''), NULLIF(p_data->>'requires_min_xp', '')::integer,
                NULLIF(p_data->>'stock', '')::integer, NULLIF(p_data->>'valid_until', '')::timestamptz,
                COALESCE((p_data->>'is_active')::boolean, true), COALESCE((p_data->>'one_per_person')::boolean, true));
    END IF;
    INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
    VALUES ('conquistas', 'reward:' || p_code, NULL, p_data, p_admin);
END
$$;

-- Entregar (físico) ou cancelar (devolve o custo ao orçamento e o estoque).
CREATE OR REPLACE FUNCTION public.admin_redemption_status(p_admin uuid, p_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v RECORD;
BEGIN
    IF p_status NOT IN ('delivered', 'cancelled') THEN RAISE EXCEPTION 'Status inválido' USING ERRCODE = '22023'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('rewards', 0));
    SELECT * INTO v FROM public.reward_redemptions WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Resgate não encontrado' USING ERRCODE = 'P0002'; END IF;
    IF v.kind <> 'fisico' THEN RAISE EXCEPTION 'Só o resgate físico tem entrega' USING ERRCODE = '22023'; END IF;
    IF v.status NOT IN ('requested') THEN RAISE EXCEPTION 'Esse resgate já foi resolvido' USING ERRCODE = '22023'; END IF;
    UPDATE public.reward_redemptions SET status = p_status, decided_by = p_admin,
           delivered_at = CASE WHEN p_status = 'delivered' THEN now() ELSE NULL END WHERE id = p_id;
    IF p_status = 'cancelled' THEN
        IF v.cost_cents > 0 THEN
            INSERT INTO public.reward_budget_entries (period, kind, amount_cents, ref, note, created_by)
            VALUES (to_char(now() AT TIME ZONE 'America/Porto_Velho', 'YYYY-MM'), 'refund', v.cost_cents, 'devolucao:' || p_id::text, 'resgate cancelado', p_admin);
        END IF;
        UPDATE public.rewards SET stock_used = GREATEST(stock_used - 1, 0), updated_at = now() WHERE code = v.reward_code AND stock IS NOT NULL;
    END IF;
    INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
    VALUES ('conquistas', 'redemption:' || p_status, NULL, jsonb_build_object('id', p_id), p_admin);
END
$$;

REVOKE ALL ON FUNCTION public._budget_available() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._promo_balance(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_reward(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_reward(text) TO authenticated;
REVOKE ALL ON FUNCTION public.my_rewards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_rewards() TO authenticated;
REVOKE ALL ON FUNCTION public.admin_reward_overview() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_budget_add(uuid, text, integer, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_reward_upsert(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_redemption_status(uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- Catálogo inicial (PROPOSTA; o dono ajusta pelo painel).
INSERT INTO public.rewards (code, kind, name, description, icon, color, value_cents, cost_cents, requires_achievement, stock, sort_order) VALUES
    ('credito-5', 'credito', 'R$ 5 de crédito promocional', 'Saldo promocional para usar no iUser. Não é dinheiro: não sai nem se transfere.', 'gift', '#f97316', 500, 500, 'primeira-compra', NULL, 10),
    ('camiseta-iuser', 'fisico', 'Camiseta iUser', 'Camiseta do iUser. Entregue pela equipe.', 'award', '#ec4899', 0, 3500, 'primeira-venda', 50, 20)
ON CONFLICT (code) DO NOTHING;
