-- 20261130000260_gamification_levels.sql
-- Gamificação iUser (especificação do dono, 10/12/2026): 7 níveis, orçamento de R$ 100 por nível,
-- venda de plano (R$ 30 → R$ 50) é a única missão que acumula além do orçamento (excedente vai para o nível seguinte),
-- XP desde o nível 1, multiplicador 1x–7x. Missões não se repetem dentro do nível (exceto venda de plano).
-- A comissão de R$ 50 por venda de plano entra como crédito 'plan' no nível do indicado e só sai pelo saque do nível.
-- ADITIVA: não altera nem remove o sistema de créditos atual (credit_*, promo_*, referral_*).
-- Rollback: supabase/rollbacks/gamification_levels_rollback.sql
BEGIN;

CREATE TABLE IF NOT EXISTS public.gamification_levels (
    level integer PRIMARY KEY CHECK (level BETWEEN 1 AND 7),
    multiplier integer NOT NULL CHECK (multiplier BETWEEN 1 AND 7),
    budget_cents integer NOT NULL DEFAULT 10000 CHECK (budget_cents > 0),
    plan_value_cents integer NOT NULL CHECK (plan_value_cents > 0)
);

CREATE TABLE IF NOT EXISTS public.gamification_missions (
    level integer NOT NULL REFERENCES public.gamification_levels(level),
    code text NOT NULL,
    label text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('plan', 'money', 'xp')),
    value_cents integer NOT NULL DEFAULT 0 CHECK (value_cents >= 0),
    xp integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
    is_active boolean NOT NULL DEFAULT true,
    PRIMARY KEY (level, code),
    CHECK (kind <> 'plan' OR value_cents > 0)
);

CREATE TABLE IF NOT EXISTS public.gamification_ledger (
    id bigserial PRIMARY KEY,
    profile_id uuid NOT NULL,
    level integer NOT NULL REFERENCES public.gamification_levels(level),
    code text NOT NULL,
    kind text NOT NULL CHECK (kind IN ('plan', 'money', 'xp')),
    money_cents integer NOT NULL DEFAULT 0 CHECK (money_cents >= 0),
    xp integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
    ref text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (profile_id, ref, level)
);
CREATE INDEX IF NOT EXISTS gamification_ledger_profile_level_idx ON public.gamification_ledger (profile_id, level);

ALTER TABLE public.gamification_levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gamification_missions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gamification_ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS gamification_levels_read ON public.gamification_levels;
CREATE POLICY gamification_levels_read ON public.gamification_levels FOR SELECT USING (true);
DROP POLICY IF EXISTS gamification_missions_read ON public.gamification_missions;
CREATE POLICY gamification_missions_read ON public.gamification_missions FOR SELECT USING (true);
REVOKE ALL ON public.gamification_ledger FROM PUBLIC, anon, authenticated;

INSERT INTO public.gamification_levels (level, multiplier, budget_cents, plan_value_cents) VALUES
    (1, 1, 10000, 3000), (2, 2, 10000, 3500), (3, 3, 10000, 4000), (4, 4, 10000, 4500),
    (5, 5, 10000, 5000), (6, 6, 10000, 5000), (7, 7, 10000, 5000)
ON CONFLICT (level) DO NOTHING;

INSERT INTO public.gamification_missions (level, code, label, kind, value_cents, xp) VALUES
    (1, 'plan_pos_pago', 'Venda de plano pós-pago', 'plan', 3000, 100),
    (1, 'plan_pre_pago', 'Venda de plano pré-pago', 'plan', 3000, 100),
    (1, 'cadastro_loja', 'Cadastro de loja', 'money', 1000, 50),
    (1, 'cadastro_veiculo', 'Cadastro de veículo', 'money', 1000, 50),
    (1, 'pedir_motorista', 'Pedir motorista', 'money', 500, 20),
    (1, 'curtida', 'Curtida', 'money', 50, 10),
    (1, 'flash', 'Flash', 'money', 300, 30),
    (1, 'comentario', 'Comentário', 'money', 150, 15),
    (2, 'plan_pos_pago', 'Venda de plano pós-pago', 'plan', 3500, 200),
    (2, 'plan_pre_pago', 'Venda de plano pré-pago', 'plan', 3500, 200),
    (2, 'pedir_motorista', 'Pedir motorista', 'money', 500, 40),
    (2, 'flash', 'Flash', 'money', 800, 60),
    (2, 'curtida', 'Curtida', 'money', 200, 20),
    (2, 'comentario', 'Comentário', 'money', 300, 30),
    (2, 'compartilhar_publicacao', 'Compartilhar publicação', 'money', 500, 40),
    (2, 'avaliar_loja_servico', 'Avaliar loja ou serviço', 'money', 500, 50),
    (2, 'seguir_loja', 'Seguir loja', 'money', 200, 20),
    (3, 'plan_pos_pago', 'Venda de plano pós-pago', 'plan', 4000, 300),
    (3, 'plan_pre_pago', 'Venda de plano pré-pago', 'plan', 4000, 300),
    (3, 'pedir_motorista', 'Pedir motorista', 'money', 400, 60),
    (3, 'flash', 'Flash', 'money', 600, 90),
    (3, 'curtida', 'Curtida', 'money', 200, 30),
    (3, 'comentario', 'Comentário', 'money', 200, 45),
    (3, 'compartilhar_publicacao', 'Compartilhar publicação', 'money', 200, 60),
    (3, 'avaliar_loja_servico', 'Avaliar loja ou serviço', 'money', 200, 75),
    (3, 'seguir_loja', 'Seguir loja', 'money', 200, 30),
    (3, 'publicar_conteudo', 'Publicar conteúdo', 'xp', 0, 90),
    (3, 'indicar_usuario_ativo', 'Indicar usuário ativo', 'xp', 0, 300),
    (3, 'convidar_loja_aprovada', 'Convidar loja aprovada', 'xp', 0, 300),
    (4, 'plan_pos_pago', 'Venda de plano pós-pago', 'plan', 4500, 400),
    (4, 'plan_pre_pago', 'Venda de plano pré-pago', 'plan', 4500, 400),
    (4, 'pedir_motorista', 'Pedir motorista', 'money', 200, 80),
    (4, 'flash', 'Flash', 'money', 300, 120),
    (4, 'curtida', 'Curtida', 'money', 100, 40),
    (4, 'comentario', 'Comentário', 'money', 100, 60),
    (4, 'compartilhar_publicacao', 'Compartilhar publicação', 'money', 100, 80),
    (4, 'avaliar_loja_servico', 'Avaliar loja ou serviço', 'money', 100, 100),
    (4, 'seguir_loja', 'Seguir loja', 'money', 100, 40),
    (4, 'publicar_conteudo', 'Publicar conteúdo', 'xp', 0, 120),
    (4, 'indicar_usuario_ativo', 'Indicar usuário ativo', 'xp', 0, 400),
    (4, 'convidar_loja_aprovada', 'Convidar loja aprovada', 'xp', 0, 400),
    (5, 'plan_pos_pago', 'Venda de plano pós-pago', 'plan', 5000, 500),
    (5, 'plan_pre_pago', 'Venda de plano pré-pago', 'plan', 5000, 500),
    (5, 'pedir_motorista', 'Pedir motorista', 'xp', 0, 100),
    (5, 'flash', 'Flash', 'xp', 0, 150),
    (5, 'curtida', 'Curtida', 'xp', 0, 50),
    (5, 'comentario', 'Comentário', 'xp', 0, 75),
    (5, 'compartilhar_publicacao', 'Compartilhar publicação', 'xp', 0, 100),
    (5, 'avaliar_loja_servico', 'Avaliar loja ou serviço', 'xp', 0, 125),
    (5, 'seguir_loja', 'Seguir loja', 'xp', 0, 50),
    (5, 'publicar_conteudo', 'Publicar conteúdo', 'xp', 0, 150),
    (5, 'indicar_usuario_ativo', 'Indicar usuário ativo', 'xp', 0, 500),
    (5, 'convidar_loja_aprovada', 'Convidar loja aprovada', 'xp', 0, 500),
    (6, 'plan_pos_pago', 'Venda de plano pós-pago', 'plan', 5000, 600),
    (6, 'plan_pre_pago', 'Venda de plano pré-pago', 'plan', 5000, 600),
    (6, 'pedir_motorista', 'Pedir motorista', 'xp', 0, 120),
    (6, 'flash', 'Flash', 'xp', 0, 180),
    (6, 'curtida', 'Curtida', 'xp', 0, 60),
    (6, 'comentario', 'Comentário', 'xp', 0, 90),
    (6, 'compartilhar_publicacao', 'Compartilhar publicação', 'xp', 0, 120),
    (6, 'avaliar_loja_servico', 'Avaliar loja ou serviço', 'xp', 0, 150),
    (6, 'seguir_loja', 'Seguir loja', 'xp', 0, 60),
    (6, 'publicar_conteudo', 'Publicar conteúdo', 'xp', 0, 180),
    (6, 'indicar_usuario_ativo', 'Indicar usuário ativo', 'xp', 0, 600),
    (6, 'convidar_loja_aprovada', 'Convidar loja aprovada', 'xp', 0, 600),
    (7, 'plan_pos_pago', 'Venda de plano pós-pago', 'plan', 5000, 700),
    (7, 'plan_pre_pago', 'Venda de plano pré-pago', 'plan', 5000, 700),
    (7, 'pedir_motorista', 'Pedir motorista', 'xp', 0, 140),
    (7, 'flash', 'Flash', 'xp', 0, 210),
    (7, 'curtida', 'Curtida', 'xp', 0, 70),
    (7, 'comentario', 'Comentário', 'xp', 0, 105),
    (7, 'compartilhar_publicacao', 'Compartilhar publicação', 'xp', 0, 140),
    (7, 'avaliar_loja_servico', 'Avaliar loja ou serviço', 'xp', 0, 175),
    (7, 'seguir_loja', 'Seguir loja', 'xp', 0, 70),
    (7, 'publicar_conteudo', 'Publicar conteúdo', 'xp', 0, 210),
    (7, 'indicar_usuario_ativo', 'Indicar usuário ativo', 'xp', 0, 700),
    (7, 'convidar_loja_aprovada', 'Convidar loja aprovada', 'xp', 0, 700)
ON CONFLICT (level, code) DO NOTHING;

CREATE OR REPLACE FUNCTION public._gam_money(p_profile uuid, p_level integer)
RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT COALESCE(SUM(money_cents), 0)::bigint FROM public.gamification_ledger WHERE profile_id = p_profile AND level = p_level
$$;

CREATE OR REPLACE FUNCTION public._gam_current_level(p_profile uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
    SELECT COALESCE(MIN(l.level), 7) FROM public.gamification_levels l
     WHERE public._gam_money(p_profile, l.level) < l.budget_cents
$$;

CREATE OR REPLACE FUNCTION public.gamification_award(p_profile uuid, p_code text, p_ref text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_level integer;
    v_m public.gamification_missions%ROWTYPE;
    v_budget integer;
    v_room bigint;
    v_take bigint;
    v_remaining bigint;
    v_lvl integer;
    v_first boolean := true;
    v_lost bigint := 0;
    v_xp integer := 0;
    v_money bigint := 0;
BEGIN
    IF p_profile IS NULL OR p_code IS NULL OR p_ref IS NULL OR btrim(p_ref) = '' THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
    END IF;
    IF EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND ref = p_ref) THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'duplicate_ref');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('gamification:' || p_profile::text, 0));
    v_level := public._gam_current_level(p_profile);

    SELECT * INTO v_m FROM public.gamification_missions WHERE level = v_level AND code = p_code AND is_active;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'not_in_level', 'level', v_level);
    END IF;
    IF v_m.kind <> 'plan' AND EXISTS (
        SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'already_done_in_level', 'level', v_level);
    END IF;

    IF v_m.kind = 'plan' THEN
        v_remaining := v_m.value_cents;
        v_lvl := v_level;
        WHILE v_remaining > 0 AND v_lvl <= 7 LOOP
            SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = v_lvl;
            v_room := GREATEST(v_budget - public._gam_money(p_profile, v_lvl), 0);
            v_take := LEAST(v_remaining, v_room);
            IF v_take > 0 OR v_first THEN
                INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, xp, ref)
                VALUES (p_profile, v_lvl, p_code, 'plan', v_take, CASE WHEN v_first THEN v_m.xp ELSE 0 END, p_ref);
                IF v_first THEN v_xp := v_m.xp; END IF;
                v_money := v_money + v_take;
                v_first := false;
            END IF;
            v_remaining := v_remaining - v_take;
            v_lvl := v_lvl + 1;
        END LOOP;
        v_lost := v_remaining;
    ELSE
        SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = v_level;
        v_room := GREATEST(v_budget - public._gam_money(p_profile, v_level), 0);
        v_take := LEAST(v_m.value_cents, v_room);
        INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, xp, ref)
        VALUES (p_profile, v_level, p_code, v_m.kind, v_take, v_m.xp, p_ref);
        v_xp := v_m.xp;
        v_money := v_take;
        v_lost := v_m.value_cents - v_take;
    END IF;

    RETURN jsonb_build_object('ok', true, 'level', v_level, 'code', p_code, 'money_cents', v_money,
                              'xp', v_xp, 'lost_cents', v_lost);
END
$$;
REVOKE ALL ON FUNCTION public.gamification_award(uuid, text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.gamification_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_levels jsonb;
    v_xp bigint;
BEGIN
    IF v_uid IS NULL THEN RETURN NULL; END IF;
    SELECT COALESCE(SUM(xp), 0) INTO v_xp FROM public.gamification_ledger WHERE profile_id = v_uid;
    SELECT jsonb_agg(jsonb_build_object(
        'level', l.level, 'multiplier', l.multiplier, 'budget_cents', l.budget_cents,
        'money_cents', public._gam_money(v_uid, l.level),
        'complete', public._gam_money(v_uid, l.level) >= l.budget_cents,
        'xp', (SELECT COALESCE(SUM(g.xp), 0) FROM public.gamification_ledger g WHERE g.profile_id = v_uid AND g.level = l.level))
        ORDER BY l.level)
      INTO v_levels FROM public.gamification_levels l;
    RETURN jsonb_build_object('current_level', public._gam_current_level(v_uid), 'xp_total', v_xp, 'levels', v_levels);
END
$$;
REVOKE ALL ON FUNCTION public.gamification_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gamification_status() TO authenticated;

COMMIT;
