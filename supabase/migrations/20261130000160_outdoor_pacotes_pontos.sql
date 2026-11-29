-- 20261130000160 — Outdoor: PACOTES DE PONTOS no lugar dos multiplicadores, lista com TODOS os itens (sem teto) e pontos por anúncio.
-- Decisões do dono (29/11/2026):
--   · todo Outdoor mostra TODOS os itens da plataforma (com ou sem pontos), em páginas; a tela mostra os 20 primeiros + "Ver mais";
--   · quem tem mais pontos fica com a vaga (sem leilão por período): o total = pontos de mérito (× multiplicador ainda ativo) + pontos comprados;
--   · pontos COMPRADOS são ETERNOS e somam sempre; ninguém perde pontos;
--   · quem compra para o item de OUTRA pessoa também ganha os pontos no próprio perfil (Outdoor de pessoas) como apoiador;
--     quem compra para o próprio item conta UMA vez só (no item);
--   · multiplicadores param de ser vendidos (os já comprados valem até o fim do período);
--   · 1 ponto por anúncio assistido (anúncio premiado), com limite diário; DESLIGADO até o AdSense estar aprovado;
--   · vendas pesam mais no Outdoor (quem usa o iUser para vender).
-- Rollback: supabase/rollbacks/outdoor_pacotes_pontos_rollback.sql

-- ---------------------------------------------------------------- 1. pacotes
CREATE TABLE IF NOT EXISTS public.outdoor_point_packages (
    code text PRIMARY KEY,
    label text NOT NULL,
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    points integer NOT NULL CHECK (points > 0),
    sort_order integer NOT NULL DEFAULT 0,
    active boolean NOT NULL DEFAULT true
);
ALTER TABLE public.outdoor_point_packages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.outdoor_point_packages FROM anon, authenticated;
GRANT SELECT ON public.outdoor_point_packages TO anon, authenticated;
DROP POLICY IF EXISTS "Todos veem os pacotes de pontos" ON public.outdoor_point_packages;
CREATE POLICY "Todos veem os pacotes de pontos" ON public.outdoor_point_packages FOR SELECT TO anon, authenticated USING (active);

INSERT INTO public.outdoor_point_packages (code, label, amount_cents, points, sort_order) VALUES
    ('bronze',   'Bronze',   1000,  100, 1),
    ('prata',    'Prata',    2500,  300, 2),
    ('ouro',     'Ouro',     5000,  700, 3),
    ('diamante', 'Diamante', 10000, 1600, 4)
ON CONFLICT (code) DO NOTHING;

-- ---------------------------------------------------------------- 2. pontos comprados/ganhos (eternos)
CREATE TABLE IF NOT EXISTS public.outdoor_bought_points (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    outdoor_kind text NOT NULL CHECK (outdoor_kind IN ('lojas','pessoas','servicos','produtos','digitais','imoveis','motoristas')),
    subject_id uuid NOT NULL,
    points integer NOT NULL CHECK (points > 0),
    buyer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
    source text NOT NULL CHECK (source IN ('purchase','support','ad','gift')),
    purchase_id uuid,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS outdoor_bought_points_subject_idx ON public.outdoor_bought_points (outdoor_kind, subject_id);
CREATE INDEX IF NOT EXISTS outdoor_bought_points_ad_idx ON public.outdoor_bought_points (buyer_id, created_at) WHERE source = 'ad';
ALTER TABLE public.outdoor_bought_points ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.outdoor_bought_points FROM anon, authenticated;
GRANT SELECT ON public.outdoor_bought_points TO authenticated;
DROP POLICY IF EXISTS "Quem comprou vê os próprios pontos" ON public.outdoor_bought_points;
CREATE POLICY "Quem comprou vê os próprios pontos" ON public.outdoor_bought_points FOR SELECT TO authenticated USING (buyer_id = auth.uid());

-- ---------------------------------------------------------------- 3. compras: agora também de pontos
ALTER TABLE public.purchases DROP CONSTRAINT IF EXISTS purchases_kind_check;
ALTER TABLE public.purchases ADD CONSTRAINT purchases_kind_check CHECK (kind IN ('multiplier','points'));
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS package text;
ALTER TABLE public.purchases ADD COLUMN IF NOT EXISTS points integer;

-- o item existe e está no ar (qualquer pessoa pode apoiar o item de outra)
CREATE OR REPLACE FUNCTION public._outdoor_subject_live(p_kind text, p_subject uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT CASE p_kind
        WHEN 'pessoas' THEN EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_subject AND NOT COALESCE(p.is_blocked, false))
        WHEN 'motoristas' THEN EXISTS (SELECT 1 FROM public.driver_vehicles v WHERE v.driver_id = p_subject)
        WHEN 'lojas' THEN EXISTS (SELECT 1 FROM public.stores s WHERE s.id = p_subject AND s.is_active)
        WHEN 'imoveis' THEN EXISTS (SELECT 1 FROM public.rental_listings r WHERE r.id = p_subject AND r.status = 'active')
        WHEN 'produtos' THEN EXISTS (SELECT 1 FROM public.products x WHERE x.id = p_subject AND x.is_active AND x.type = 'physical')
        WHEN 'servicos' THEN EXISTS (SELECT 1 FROM public.products x WHERE x.id = p_subject AND x.is_active AND x.type = 'service')
        WHEN 'digitais' THEN EXISTS (SELECT 1 FROM public.products x WHERE x.id = p_subject AND x.is_active AND x.type = 'digital')
        ELSE false END
$$;
REVOKE ALL ON FUNCTION public._outdoor_subject_live(text, uuid) FROM PUBLIC, anon, authenticated;

-- cria a compra de um pacote (a rota do servidor chama com a pessoa logada); devolve o id para cobrar
CREATE OR REPLACE FUNCTION public.purchase_create_points(p_package text, p_kind text, p_subject uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me uuid := auth.uid(); v_pkg public.outdoor_point_packages%ROWTYPE; v_id uuid;
BEGIN
    IF v_me IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO v_pkg FROM public.outdoor_point_packages WHERE code = p_package AND active;
    IF NOT FOUND THEN RAISE EXCEPTION 'Esse pacote não existe.' USING ERRCODE = '22023', HINT = 'purchase_unknown'; END IF;
    IF NOT public._outdoor_subject_live(p_kind, p_subject) THEN
        RAISE EXCEPTION 'Esse item não está no ar.' USING ERRCODE = '22023', HINT = 'purchase_subject';
    END IF;
    INSERT INTO public.purchases (buyer_id, kind, outdoor_kind, subject_id, amount_cents, package, points)
    VALUES (v_me, 'points', p_kind, p_subject, v_pkg.amount_cents, v_pkg.code, v_pkg.points)
    RETURNING id INTO v_id;
    RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.purchase_create_points(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_create_points(text, text, uuid) TO authenticated;

-- multiplicador não é mais vendido (os já comprados seguem valendo até o fim)
CREATE OR REPLACE FUNCTION public.purchase_create_multiplier(p_kind text, p_period text, p_subject uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    RAISE EXCEPTION 'Os multiplicadores saíram: agora você compra pacotes de pontos.' USING ERRCODE = '22023', HINT = 'multiplier_retired';
END $$;

-- confirma o pagamento (webhook). Pontos: entram no item e, se o item é de OUTRA pessoa, também no perfil de quem comprou (apoiador).
-- Idempotente: pagar de novo não credita outra vez.
CREATE OR REPLACE FUNCTION public.purchase_fulfill(p_purchase uuid, p_asaas_payment text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_p public.purchases%ROWTYPE; v_price public.outdoor_multiplier_prices%ROWTYPE; v_start timestamptz; v_end timestamptz; v_len interval;
BEGIN
    IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Só o serviço.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO v_p FROM public.purchases WHERE id = p_purchase FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Compra não encontrada.' USING ERRCODE = '22023'; END IF;
    IF v_p.status = 'paid' THEN RETURN false; END IF;

    IF v_p.kind = 'points' THEN
        INSERT INTO public.outdoor_bought_points (outdoor_kind, subject_id, points, buyer_id, source, purchase_id)
        VALUES (v_p.outdoor_kind, v_p.subject_id, v_p.points, v_p.buyer_id, 'purchase', v_p.id);
        -- apoiador: comprou para o item de outra pessoa → os pontos também valem no perfil dela (conta uma vez quando é o dono)
        IF NOT public._subject_belongs_to(v_p.outdoor_kind, v_p.subject_id, v_p.buyer_id) THEN
            INSERT INTO public.outdoor_bought_points (outdoor_kind, subject_id, points, buyer_id, source, purchase_id)
            VALUES ('pessoas', v_p.buyer_id, v_p.points, v_p.buyer_id, 'support', v_p.id);
        END IF;
    ELSE
        SELECT * INTO v_price FROM public.outdoor_multiplier_prices WHERE outdoor_kind = v_p.outdoor_kind AND period = v_p.period;
        v_len := CASE v_p.period WHEN 'day' THEN interval '1 day' WHEN 'week' THEN interval '7 days' ELSE interval '1 month' END;
        SELECT greatest(now(), coalesce(max(ends_at), now())) INTO v_start FROM public.outdoor_multipliers
         WHERE outdoor_kind = v_p.outdoor_kind AND subject_id = v_p.subject_id;
        v_end := v_start + v_len;
        INSERT INTO public.outdoor_multipliers (buyer_id, outdoor_kind, subject_id, multiplier, starts_at, ends_at, purchase_id)
        VALUES (v_p.buyer_id, v_p.outdoor_kind, v_p.subject_id, v_price.multiplier, v_start, v_end, v_p.id);
    END IF;

    UPDATE public.purchases SET status = 'paid', paid_at = now(), asaas_payment_id = coalesce(asaas_payment_id, p_asaas_payment) WHERE id = p_purchase;
    RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.purchase_fulfill(uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------- 4. anúncio premiado: 1 ponto por anúncio (DESLIGADO até o AdSense)
CREATE TABLE IF NOT EXISTS public.outdoor_ad_settings (
    id boolean PRIMARY KEY DEFAULT true CHECK (id),
    enabled boolean NOT NULL DEFAULT false,
    points_per_ad integer NOT NULL DEFAULT 1 CHECK (points_per_ad BETWEEN 1 AND 100),
    daily_cap integer NOT NULL DEFAULT 20 CHECK (daily_cap BETWEEN 1 AND 500),
    min_account_days integer NOT NULL DEFAULT 1 CHECK (min_account_days >= 0)
);
INSERT INTO public.outdoor_ad_settings (id) VALUES (true) ON CONFLICT (id) DO NOTHING;
ALTER TABLE public.outdoor_ad_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.outdoor_ad_settings FROM anon, authenticated;

-- a pessoa assistiu um anúncio premiado: credita os pontos no item que ela escolheu (dela ou de quem ela apoia)
CREATE OR REPLACE FUNCTION public.outdoor_ad_reward(p_kind text, p_subject uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me uuid := auth.uid(); v_s public.outdoor_ad_settings%ROWTYPE; v_today integer; v_created timestamptz;
BEGIN
    IF v_me IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO v_s FROM public.outdoor_ad_settings WHERE id;
    IF NOT COALESCE(v_s.enabled, false) THEN RETURN jsonb_build_object('ok', false, 'error', 'disabled'); END IF;
    SELECT created_at INTO v_created FROM auth.users WHERE id = v_me;
    IF v_created IS NULL OR v_created > now() - make_interval(days => v_s.min_account_days) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'account_too_new');
    END IF;
    IF NOT public._outdoor_subject_live(p_kind, p_subject) THEN RETURN jsonb_build_object('ok', false, 'error', 'subject'); END IF;
    PERFORM pg_advisory_xact_lock(hashtext('outdoor_ad:' || v_me::text));
    SELECT count(*) INTO v_today FROM public.outdoor_bought_points
     WHERE buyer_id = v_me AND source = 'ad' AND created_at > date_trunc('day', now() AT TIME ZONE 'America/Porto_Velho') AT TIME ZONE 'America/Porto_Velho';
    IF v_today >= v_s.daily_cap THEN RETURN jsonb_build_object('ok', false, 'error', 'daily_cap', 'today', v_today, 'cap', v_s.daily_cap); END IF;
    INSERT INTO public.outdoor_bought_points (outdoor_kind, subject_id, points, buyer_id, source)
    VALUES (p_kind, p_subject, v_s.points_per_ad, v_me, 'ad');
    RETURN jsonb_build_object('ok', true, 'points', v_s.points_per_ad, 'today', v_today + 1, 'cap', v_s.daily_cap);
END $$;
REVOKE ALL ON FUNCTION public.outdoor_ad_reward(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.outdoor_ad_reward(text, uuid) TO authenticated;

-- ---------------------------------------------------------------- 5. o Outdoor com TODOS os itens, em páginas
-- Base: todos os itens no ar do tipo, com os pontos de mérito (0 quando ainda não tem). Só o banco chama.
CREATE OR REPLACE FUNCTION public._outdoor_subjects(p_kind text)
RETURNS TABLE(id uuid, slug text, owner_slug text, name text, image text, organic numeric, level integer, tiebreak bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
BEGIN
    IF p_kind = 'lojas' THEN
        RETURN QUERY
        SELECT s.id, s."storeSlug"::text, NULL::text, s.name::text, s.logo_url::text, COALESCE(o.points, 0), COALESCE(s.store_level, 0)::integer, 0::bigint
          FROM public.stores s LEFT JOIN public.outdoor_scores o ON o.kind = 'lojas' AND o.subject_id = s.id
         WHERE s.is_active AND s."storeSlug" IS NOT NULL;
    ELSIF p_kind = 'pessoas' THEN
        RETURN QUERY
        SELECT p.id, p."profileSlug"::text, NULL::text, p.name::text, p.avatar_url::text, COALESCE(t.points, 0), 0, COALESCE(p.view_count, 0)::bigint
          FROM public.profiles p LEFT JOIN public._outdoor_compute('pessoas') t ON t.id = p.id
         WHERE p."profileSlug" IS NOT NULL AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false);
    ELSIF p_kind = 'imoveis' THEN
        RETURN QUERY
        SELECT r.id, r.slug::text, NULL::text, r.title::text, (r.photos)[1]::text, COALESCE(o.points, 0), 0, 0::bigint
          FROM public.rental_listings r LEFT JOIN public.outdoor_scores o ON o.kind = 'imoveis' AND o.subject_id = r.id
         WHERE r.status = 'active' AND r.slug IS NOT NULL;
    ELSIF p_kind = 'motoristas' THEN
        RETURN QUERY
        SELECT p.id, v.vehicle_slug::text, NULL::text, p.name::text, p.avatar_url::text, COALESCE(o.points, 0), 0, 0::bigint
          FROM public.profiles p
          JOIN LATERAL (SELECT dv.vehicle_slug FROM public.driver_vehicles dv WHERE dv.driver_id = p.id AND dv.vehicle_slug IS NOT NULL ORDER BY dv.updated_at DESC LIMIT 1) v ON true
          LEFT JOIN public.outdoor_scores o ON o.kind = 'motoristas' AND o.subject_id = p.id
         WHERE COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false);
    ELSIF p_kind IN ('servicos', 'produtos', 'digitais') THEN
        RETURN QUERY
        SELECT x.id, x.slug::text, COALESCE(s."storeSlug", ow."profileSlug")::text, x.name::text, x.image_url::text, COALESCE(o.points, 0), 0, 0::bigint
          FROM public.products x
          LEFT JOIN public.stores s ON s.id = x.store_id
          LEFT JOIN public.profiles ow ON ow.id = x.owner_id
          LEFT JOIN public.outdoor_scores o ON o.kind = p_kind AND o.subject_id = x.id
         WHERE x.is_active AND x.slug IS NOT NULL
           AND x.type = CASE p_kind WHEN 'produtos' THEN 'physical' WHEN 'servicos' THEN 'service' ELSE 'digital' END
           AND x.listing_type IS DISTINCT FROM 'publication'
           AND (x.store_id IS NULL OR s.is_active);
    END IF;
END $$;
REVOKE ALL ON FUNCTION public._outdoor_subjects(text) FROM PUBLIC, anon, authenticated;

-- Uma página do Outdoor: total = mérito (× multiplicador ainda ativo) + pontos comprados/ganhos. A colocação é a da lista inteira.
CREATE OR REPLACE FUNCTION public.get_outdoor_page(p_kind text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
RETURNS TABLE(id uuid, slug text, owner_slug text, name text, image text, points integer, rank integer, level integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    WITH mult AS (
        SELECT m.subject_id, max(m.multiplier) AS m FROM public.outdoor_multipliers m
         WHERE m.outdoor_kind = p_kind AND now() BETWEEN m.starts_at AND m.ends_at GROUP BY m.subject_id
    ), bought AS (
        SELECT b.subject_id, sum(b.points) AS b FROM public.outdoor_bought_points b WHERE b.outdoor_kind = p_kind GROUP BY b.subject_id
    ), scored AS (
        SELECT s.id, s.slug, s.owner_slug, s.name, s.image, s.level, s.tiebreak,
               (round(s.organic * COALESCE(mu.m, 1)) + COALESCE(bo.b, 0))::integer AS total
          FROM public._outdoor_subjects(p_kind) s
          LEFT JOIN mult mu ON mu.subject_id = s.id
          LEFT JOIN bought bo ON bo.subject_id = s.id
         WHERE NOT public._private_hidden(s.id)
    ), ranked AS (
        SELECT sc.*, row_number() OVER (ORDER BY sc.total DESC, sc.tiebreak DESC, sc.id)::integer AS rk FROM scored sc
    )
    SELECT r.id, r.slug, r.owner_slug, r.name, r.image, r.total, r.rk, r.level
      FROM ranked r
     ORDER BY r.rk
     LIMIT greatest(1, least(coalesce(p_limit, 20), 100))
    OFFSET greatest(0, coalesce(p_offset, 0))
$$;
REVOKE ALL ON FUNCTION public.get_outdoor_page(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_outdoor_page(text, integer, integer) TO anon, authenticated;

-- a função de sempre continua (as telas antigas chamam): agora é a 1ª página da lista inteira
CREATE OR REPLACE FUNCTION public.get_outdoor(p_kind text, p_limit integer DEFAULT 20)
RETURNS TABLE(id uuid, slug text, owner_slug text, name text, image text, points integer, rank integer, level integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT * FROM public.get_outdoor_page(p_kind, p_limit, 0)
$$;
REVOKE ALL ON FUNCTION public.get_outdoor(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_outdoor(text, integer) TO anon, authenticated;

-- ---------------------------------------------------------------- 6. vendas pesam mais (quem usa o iUser para vender)
UPDATE public.outdoor_rules SET weight = 10 WHERE kind = 'lojas'    AND signal = 'sales';
UPDATE public.outdoor_rules SET weight = 5  WHERE kind = 'lojas'    AND signal = 'customers';
UPDATE public.outdoor_rules SET weight = 10 WHERE kind = 'produtos' AND signal = 'sold';
UPDATE public.outdoor_rules SET weight = 10 WHERE kind = 'digitais' AND signal = 'sales';
UPDATE public.outdoor_rules SET weight = 10 WHERE kind = 'servicos' AND signal = 'bookings';
SELECT public.refresh_outdoor_scores();
