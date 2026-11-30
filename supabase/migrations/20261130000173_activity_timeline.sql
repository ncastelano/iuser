-- Atividade do iUser na linha do tempo (30/11/2026): cada coisa relevante que acontece vira um EVENTO, em ordem de tempo.
--   entrou (perfil criado) · loja (loja criada) · produto · servico (serviço publicado) · publicacao · flash ·
--   imovel (anúncio de aluguel) · motorista_online (motorista ligou o modo e ficou disponível).
-- Os eventos são gravados por gatilho (ninguém grava pelo app). A leitura monta o texto com os dados ATUAIS
-- e só mostra o que está no ar (ativo, não oculto por denúncia, loja pública). Só colunas públicas.

CREATE TABLE IF NOT EXISTS public.activity_events (
    id bigserial PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('entrou','loja','produto','servico','publicacao','flash','imovel','motorista_online')),
    ref_id uuid NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_events_created_idx ON public.activity_events (created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS activity_events_once ON public.activity_events (kind, ref_id);
ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activity_events FROM PUBLIC, anon, authenticated;

-- gravação: só por gatilho (SECURITY DEFINER); um evento por coisa (índice único)
CREATE OR REPLACE FUNCTION public._activity_add(p_kind text, p_ref uuid, p_at timestamptz) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    INSERT INTO public.activity_events (kind, ref_id, created_at) VALUES (p_kind, p_ref, COALESCE(p_at, now()))
    ON CONFLICT (kind, ref_id) DO NOTHING
$$;
REVOKE ALL ON FUNCTION public._activity_add(text, uuid, timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._activity_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public._activity_add('entrou', NEW.id, NEW.created_at); RETURN NULL; END; $$;
CREATE OR REPLACE FUNCTION public._activity_store() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public._activity_add('loja', NEW.id, NEW.created_at); RETURN NULL; END; $$;
CREATE OR REPLACE FUNCTION public._activity_product() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.listing_type = 'publication' THEN PERFORM public._activity_add('publicacao', NEW.id, NEW.created_at);
    ELSIF NEW.type = 'service' OR NEW.listing_type = 'service_offer' THEN PERFORM public._activity_add('servico', NEW.id, NEW.created_at);
    ELSE PERFORM public._activity_add('produto', NEW.id, NEW.created_at);
    END IF;
    RETURN NULL;
END; $$;
CREATE OR REPLACE FUNCTION public._activity_flash() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public._activity_add('flash', NEW.id, NEW.created_at); RETURN NULL; END; $$;
CREATE OR REPLACE FUNCTION public._activity_rental() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN PERFORM public._activity_add('imovel', NEW.id, NEW.created_at); RETURN NULL; END; $$;
-- motorista: só quando o modo LIGA (de desligado para ligado)
CREATE OR REPLACE FUNCTION public._activity_driver_online() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.driver_mode_active IS TRUE AND (OLD.driver_mode_active IS DISTINCT FROM TRUE) THEN
        PERFORM public._activity_add('motorista_online', NEW.driver_id, now());
    END IF;
    RETURN NULL;
END; $$;
REVOKE ALL ON FUNCTION public._activity_profile(), public._activity_store(), public._activity_product(), public._activity_flash(), public._activity_rental(), public._activity_driver_online() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS activity_profiles ON public.profiles;
CREATE TRIGGER activity_profiles AFTER INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public._activity_profile();
DROP TRIGGER IF EXISTS activity_stores ON public.stores;
CREATE TRIGGER activity_stores AFTER INSERT ON public.stores FOR EACH ROW EXECUTE FUNCTION public._activity_store();
DROP TRIGGER IF EXISTS activity_products ON public.products;
CREATE TRIGGER activity_products AFTER INSERT ON public.products FOR EACH ROW EXECUTE FUNCTION public._activity_product();
DROP TRIGGER IF EXISTS activity_flashes ON public.flashes;
CREATE TRIGGER activity_flashes AFTER INSERT ON public.flashes FOR EACH ROW EXECUTE FUNCTION public._activity_flash();
DROP TRIGGER IF EXISTS activity_rentals ON public.rental_listings;
CREATE TRIGGER activity_rentals AFTER INSERT ON public.rental_listings FOR EACH ROW EXECUTE FUNCTION public._activity_rental();
DROP TRIGGER IF EXISTS activity_driver_online ON public.driver_pricing;
CREATE TRIGGER activity_driver_online AFTER UPDATE OF driver_mode_active ON public.driver_pricing FOR EACH ROW EXECUTE FUNCTION public._activity_driver_online();

-- histórico: o que já existe nos últimos 7 dias entra como evento (com a data em que aconteceu)
INSERT INTO public.activity_events (kind, ref_id, created_at)
SELECT 'entrou', pr.id, pr.created_at FROM public.profiles pr WHERE pr.created_at > now() - interval '7 days'
ON CONFLICT (kind, ref_id) DO NOTHING;
INSERT INTO public.activity_events (kind, ref_id, created_at)
SELECT 'loja', st.id, st.created_at FROM public.stores st WHERE st.created_at > now() - interval '7 days'
ON CONFLICT (kind, ref_id) DO NOTHING;
INSERT INTO public.activity_events (kind, ref_id, created_at)
SELECT CASE WHEN p.listing_type = 'publication' THEN 'publicacao'
            WHEN p.type = 'service' OR p.listing_type = 'service_offer' THEN 'servico'
            ELSE 'produto' END, p.id, p.created_at
FROM public.products p WHERE p.created_at > now() - interval '7 days'
ON CONFLICT (kind, ref_id) DO NOTHING;
INSERT INTO public.activity_events (kind, ref_id, created_at)
SELECT 'flash', f.id, f.created_at FROM public.flashes f WHERE f.created_at > now() - interval '7 days'
ON CONFLICT (kind, ref_id) DO NOTHING;
INSERT INTO public.activity_events (kind, ref_id, created_at)
SELECT 'imovel', rl.id, rl.created_at FROM public.rental_listings rl WHERE rl.created_at > now() - interval '7 days'
ON CONFLICT (kind, ref_id) DO NOTHING;

-- a linha do tempo: lê os eventos e monta o texto com o que está no ar agora
DROP FUNCTION IF EXISTS public.get_home_timeline(int);
CREATE OR REPLACE FUNCTION public.get_home_timeline(p_limit int DEFAULT 30)
RETURNS TABLE (
    kind text, id uuid, title text, body text, image text,
    author_name text, author_slug text, author_image text,
    href text, created_at timestamptz, likes int, comments int
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
WITH ev AS (
    SELECT e.* FROM public.activity_events e
    WHERE e.created_at > now() - interval '7 days'
    ORDER BY e.created_at DESC
    LIMIT 300
),
rows AS (
    -- quem entrou
    SELECT ev.kind, pr.id, NULL::text AS title, NULL::text AS body, NULL::text AS image,
           pr.name AS author_name, pr."profileSlug" AS author_slug, pr.avatar_url AS author_image,
           '/' || pr."profileSlug" AS href, ev.created_at, 0 AS likes, 0 AS comments
    FROM ev JOIN public.profiles pr ON pr.id = ev.ref_id
    WHERE ev.kind = 'entrou' AND pr.is_active AND NOT pr.is_blocked AND pr."profileSlug" IS NOT NULL

    UNION ALL
    -- motorista ficou online
    SELECT ev.kind, pr.id, NULL, NULL, NULL,
           pr.name, pr."profileSlug", pr.avatar_url,
           '/' || pr."profileSlug", ev.created_at, 0, 0
    FROM ev JOIN public.profiles pr ON pr.id = ev.ref_id
    WHERE ev.kind = 'motorista_online' AND pr.is_active AND NOT pr.is_blocked AND pr."profileSlug" IS NOT NULL

    UNION ALL
    -- loja criada
    SELECT ev.kind, st.id, st.name, st.meta_description, st.logo_url,
           st.name, st."storeSlug", st.logo_url,
           '/' || st."storeSlug", ev.created_at, 0, 0
    FROM ev JOIN public.stores st ON st.id = ev.ref_id
    WHERE ev.kind = 'loja' AND st.is_active AND NOT COALESCE(st.is_private, false)
      AND st."storeSlug" IS NOT NULL AND NOT public._is_hidden('store', st.id)

    UNION ALL
    -- produto, serviço e publicação (no ar, de loja ativa ou de pessoa)
    SELECT ev.kind, p.id, p.name, p.description, p.image_url,
           COALESCE(st.name, pr.name), COALESCE(st."storeSlug", pr."profileSlug"),
           COALESCE(st.logo_url, pr.avatar_url),
           '/' || COALESCE(st."storeSlug", pr."profileSlug") || '/' || p.slug, ev.created_at, 0, 0
    FROM ev JOIN public.products p ON p.id = ev.ref_id
    LEFT JOIN public.stores st ON st.id = p.store_id
    LEFT JOIN public.profiles pr ON pr.id = p.owner_id
    WHERE ev.kind IN ('produto','servico','publicacao') AND p.is_active
      AND (st.id IS NULL OR st.is_active) AND NOT public._is_hidden('product', p.id)
      AND COALESCE(st."storeSlug", pr."profileSlug") IS NOT NULL

    UNION ALL
    -- flash
    SELECT ev.kind, f.id, NULL, f.content,
           CASE WHEN f.media_url LIKE 'http%' THEN f.media_url END,
           pr.name, pr."profileSlug", pr.avatar_url,
           '/flash?de=' || f.id::text, ev.created_at, f.like_count, f.comment_count
    FROM ev JOIN public.flashes f ON f.id = ev.ref_id
    JOIN public.profiles pr ON pr.id = f.author_id
    WHERE ev.kind = 'flash' AND pr.is_active AND NOT pr.is_blocked AND NOT public._is_hidden('flash', f.id)

    UNION ALL
    -- anúncio de aluguel
    SELECT ev.kind, rl.id, rl.title, NULL, NULL,
           pr.name, pr."profileSlug", pr.avatar_url,
           '/imoveis/' || rl.slug, ev.created_at, 0, 0
    FROM ev JOIN public.rental_listings rl ON rl.id = ev.ref_id
    LEFT JOIN public.profiles pr ON pr.id = rl.owner_id
    WHERE ev.kind = 'imovel'
)
SELECT r.kind, r.id, r.title, r.body, r.image, r.author_name, r.author_slug, r.author_image,
       r.href, r.created_at, r.likes, r.comments
FROM rows r
ORDER BY r.created_at DESC
LIMIT LEAST(GREATEST(COALESCE(p_limit, 30), 1), 60)
$$;

REVOKE ALL ON FUNCTION public.get_home_timeline(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_home_timeline(int) TO anon, authenticated, service_role;
