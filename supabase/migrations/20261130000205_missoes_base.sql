-- iUser Conquistas — base das missões (decisões de 02/12/2026)
--   1) UMA escala de patentes para as quatro trilhas (Comunidade, Comerciante, Motorista, Prestador):
--      Bronze 0–499 · Prata 500–1.499 · Ouro 1.500–3.499 · Platina 3.500–6.999 · Diamante 7.000+.
--      As conquistas ligadas a patente (títulos e placa) acompanham a nova escala.
--      A trilha Recrutador NÃO entra aqui: a patente dela é a graduação (decisão pendente, ver docs/conquistas/POLITICA-XP-MISSOES.md).
--   2) FAVORITOS DE PRODUTO e FAVORITOS DE MOTORISTA (missões de favoritar).
--   3) TEMPO ONLINE de motorista, registrado por minuto e por dia (missão "fique online 4 horas").
-- Nada aqui concede XP por si só: as missões que usam estes dados entram depois da aprovação da política.
-- Rollback: supabase/rollbacks/missoes_base_rollback.sql

-- ── 1) Patentes únicas ──────────────────────────────────────────────────────────────────────────────────────────────
UPDATE public.track_ranks SET min_xp = CASE code
        WHEN 'bronze' THEN 0 WHEN 'prata' THEN 500 WHEN 'ouro' THEN 1500 WHEN 'platina' THEN 3500 WHEN 'diamante' THEN 7000 END,
    updated_at = now()
 WHERE track IN ('consumidor', 'comerciante', 'motorista', 'prestador');

UPDATE public.achievements SET rule_value = 500,  updated_at = now() WHERE code IN ('vendedor-prata', 'motorista-prata');
UPDATE public.achievements SET rule_value = 1500, updated_at = now() WHERE code = 'vendedor-ouro';
UPDATE public.achievements SET rule_value = 7000, updated_at = now() WHERE code = 'placa-diamante-comerciante';

-- ── 2) Favoritos ────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_favorites (
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, product_id)
);
CREATE INDEX IF NOT EXISTS product_favorites_product_idx ON public.product_favorites (product_id);
ALTER TABLE public.product_favorites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_favorites FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.driver_favorites (
    profile_id        uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    driver_profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at        timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, driver_profile_id),
    CHECK (profile_id <> driver_profile_id)
);
CREATE INDEX IF NOT EXISTS driver_favorites_driver_idx ON public.driver_favorites (driver_profile_id);
ALTER TABLE public.driver_favorites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_favorites FROM PUBLIC, anon, authenticated;

-- Liga/desliga: devolve true se ficou favorito, false se saiu. Só a própria pessoa, só produto ativo.
CREATE OR REPLACE FUNCTION public.toggle_product_favorite(p_product uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_me uuid := auth.uid();
BEGIN
    IF v_me IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para favoritar' USING ERRCODE = '42501'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product AND is_active) THEN
        RAISE EXCEPTION 'Esse produto não está disponível' USING ERRCODE = 'P0002';
    END IF;
    IF EXISTS (SELECT 1 FROM public.product_favorites WHERE profile_id = v_me AND product_id = p_product) THEN
        DELETE FROM public.product_favorites WHERE profile_id = v_me AND product_id = p_product;
        RETURN false;
    END IF;
    INSERT INTO public.product_favorites (profile_id, product_id) VALUES (v_me, p_product);
    RETURN true;
END
$$;

CREATE OR REPLACE FUNCTION public.toggle_driver_favorite(p_driver uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_me uuid := auth.uid();
BEGIN
    IF v_me IS NULL THEN RAISE EXCEPTION 'Entre na sua conta para favoritar' USING ERRCODE = '42501'; END IF;
    IF p_driver = v_me THEN RAISE EXCEPTION 'Você não pode favoritar a si mesmo' USING ERRCODE = '22023'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_driver AND is_active AND NOT COALESCE(is_blocked, false)) THEN
        RAISE EXCEPTION 'Esse motorista não está disponível' USING ERRCODE = 'P0002';
    END IF;
    IF EXISTS (SELECT 1 FROM public.driver_favorites WHERE profile_id = v_me AND driver_profile_id = p_driver) THEN
        DELETE FROM public.driver_favorites WHERE profile_id = v_me AND driver_profile_id = p_driver;
        RETURN false;
    END IF;
    INSERT INTO public.driver_favorites (profile_id, driver_profile_id) VALUES (v_me, p_driver);
    RETURN true;
END
$$;

-- Os meus favoritos (só ids): para a tela marcar o coração.
CREATE OR REPLACE FUNCTION public.my_favorites()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE jsonb_build_object(
        'products', COALESCE((SELECT jsonb_agg(product_id) FROM public.product_favorites WHERE profile_id = auth.uid()), '[]'::jsonb),
        'drivers',  COALESCE((SELECT jsonb_agg(driver_profile_id) FROM public.driver_favorites WHERE profile_id = auth.uid()), '[]'::jsonb)
    ) END
$$;

-- ── 3) Tempo online do motorista ────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.driver_online_minutes (
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    day        date NOT NULL,
    minutes    integer NOT NULL DEFAULT 0 CHECK (minutes >= 0),
    last_at    timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, day)
);
ALTER TABLE public.driver_online_minutes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.driver_online_minutes FROM PUBLIC, anon, authenticated;

-- Batida de presença (o app chama a cada poucos minutos com o modo motorista ligado). Soma 4 minutos, no máximo 1 batida a cada 4 minutos.
-- Só conta com o modo motorista ligado. Devolve os minutos de hoje (fuso de Porto Velho).
CREATE OR REPLACE FUNCTION public.record_driver_online()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_me uuid := auth.uid(); v_day date := (now() AT TIME ZONE 'America/Porto_Velho')::date; v_last timestamptz; v_min integer;
BEGIN
    IF v_me IS NULL THEN RETURN 0; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_pricing WHERE driver_id = v_me AND driver_mode_active) THEN RETURN 0; END IF;
    SELECT last_at, minutes INTO v_last, v_min FROM public.driver_online_minutes WHERE profile_id = v_me AND day = v_day;
    IF v_last IS NULL THEN
        INSERT INTO public.driver_online_minutes (profile_id, day, minutes, last_at) VALUES (v_me, v_day, 4, now());
        RETURN 4;
    END IF;
    IF now() - v_last < interval '4 minutes' THEN RETURN v_min; END IF;
    UPDATE public.driver_online_minutes SET minutes = minutes + 4, last_at = now()
     WHERE profile_id = v_me AND day = v_day RETURNING minutes INTO v_min;
    RETURN v_min;
END
$$;

REVOKE ALL ON FUNCTION public.toggle_product_favorite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_product_favorite(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.toggle_driver_favorite(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_driver_favorite(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.my_favorites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_favorites() TO authenticated;
REVOKE ALL ON FUNCTION public.record_driver_online() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_driver_online() TO authenticated;
