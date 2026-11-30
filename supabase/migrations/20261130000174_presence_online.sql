-- Pessoa ONLINE na linha do tempo (30/11/2026).
-- O app avisa a cada ~2 min que a pessoa está ativa (touch_presence). Quando ela VOLTA depois de 30 min parada,
-- vira um evento 'pessoa_online' na linha do tempo. Pode acontecer várias vezes (uma por hora, no máximo).
-- A presença fica numa tabela PRIVADA (ninguém lê direto): só o próprio app, pela função, e o evento público.

-- 1) eventos podem repetir por "slot" (padrão 'once': continua valendo para criação, uma vez por coisa)
ALTER TABLE public.activity_events ADD COLUMN IF NOT EXISTS slot text NOT NULL DEFAULT 'once';
ALTER TABLE public.activity_events DROP CONSTRAINT IF EXISTS activity_events_kind_check;
ALTER TABLE public.activity_events ADD CONSTRAINT activity_events_kind_check CHECK (kind IN
    ('entrou','loja','produto','servico','publicacao','flash','imovel','motorista_online','pessoa_online','loja_online'));
DROP INDEX IF EXISTS public.activity_events_once;
CREATE UNIQUE INDEX activity_events_once ON public.activity_events (kind, ref_id, slot);

CREATE OR REPLACE FUNCTION public._activity_add(p_kind text, p_ref uuid, p_at timestamptz, p_slot text DEFAULT 'once') RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
    INSERT INTO public.activity_events (kind, ref_id, created_at, slot) VALUES (p_kind, p_ref, COALESCE(p_at, now()), COALESCE(p_slot, 'once'))
    ON CONFLICT (kind, ref_id, slot) DO NOTHING
$$;
REVOKE ALL ON FUNCTION public._activity_add(text, uuid, timestamptz, text) FROM PUBLIC, anon, authenticated;
-- a versão antiga (sem slot) sairia com o conflito de (kind, ref_id): as chamadas de 3 argumentos passam a usar a de 4 (slot padrão)
DROP FUNCTION IF EXISTS public._activity_add(text, uuid, timestamptz);

-- 2) presença: privada, uma linha por pessoa
CREATE TABLE IF NOT EXISTS public.profile_presence (
    profile_id uuid PRIMARY KEY,
    last_seen_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.profile_presence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.profile_presence FROM PUBLIC, anon, authenticated;

-- o app chama isto (logado) a cada ~2 min com a aba visível. Devolve true quando a pessoa acabou de voltar.
CREATE OR REPLACE FUNCTION public.touch_presence() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_prev timestamptz;
    v_back boolean := false;
    v_day text;
BEGIN
    IF v_uid IS NULL THEN RETURN false; END IF;
    SELECT last_seen_at INTO v_prev FROM public.profile_presence WHERE profile_id = v_uid;
    IF v_prev IS NULL OR v_prev < now() - interval '30 minutes' THEN
        v_back := true;
        -- uma vez POR DIA por pessoa e por loja dela, para não encher a linha do tempo
        v_day := to_char(now() AT TIME ZONE 'America/Porto_Velho', 'YYYY-MM-DD');
        PERFORM public._activity_add('pessoa_online', v_uid, now(), v_day);
        INSERT INTO public.activity_events (kind, ref_id, created_at, slot)
        SELECT 'loja_online', st.id, now(), v_day FROM public.stores st
        WHERE st.owner_id = v_uid AND st.is_active
        ON CONFLICT (kind, ref_id, slot) DO NOTHING;
    END IF;
    INSERT INTO public.profile_presence (profile_id, last_seen_at) VALUES (v_uid, now())
    ON CONFLICT (profile_id) DO UPDATE SET last_seen_at = now();
    RETURN v_back;
END; $$;
REVOKE ALL ON FUNCTION public.touch_presence() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_presence() TO authenticated, service_role;

-- 3) a linha do tempo passa a mostrar quem ficou online (mesma função da 173, com mais um tipo)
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
    SELECT ev.kind, pr.id, NULL::text AS title, NULL::text AS body, NULL::text AS image,
           pr.name AS author_name, pr."profileSlug" AS author_slug, pr.avatar_url AS author_image,
           '/' || pr."profileSlug" AS href, ev.created_at, 0 AS likes, 0 AS comments
    FROM ev JOIN public.profiles pr ON pr.id = ev.ref_id
    WHERE ev.kind = 'entrou' AND pr.is_active AND NOT pr.is_blocked AND pr."profileSlug" IS NOT NULL

    UNION ALL
    SELECT ev.kind, pr.id, NULL, NULL, NULL,
           pr.name, pr."profileSlug", pr.avatar_url,
           '/' || pr."profileSlug", ev.created_at, 0, 0
    FROM ev JOIN public.profiles pr ON pr.id = ev.ref_id
    WHERE ev.kind IN ('motorista_online','pessoa_online') AND pr.is_active AND NOT pr.is_blocked AND pr."profileSlug" IS NOT NULL

    UNION ALL
    SELECT ev.kind, st.id, st.name, st.meta_description, st.logo_url,
           st.name, st."storeSlug", st.logo_url,
           '/' || st."storeSlug", ev.created_at, 0, 0
    FROM ev JOIN public.stores st ON st.id = ev.ref_id
    WHERE ev.kind IN ('loja','loja_online') AND st.is_active AND NOT COALESCE(st.is_private, false)
      AND st."storeSlug" IS NOT NULL AND NOT public._is_hidden('store', st.id)

    UNION ALL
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
    SELECT ev.kind, f.id, NULL, f.content,
           CASE WHEN f.media_url LIKE 'http%' THEN f.media_url END,
           pr.name, pr."profileSlug", pr.avatar_url,
           '/flash?de=' || f.id::text, ev.created_at, f.like_count, f.comment_count
    FROM ev JOIN public.flashes f ON f.id = ev.ref_id
    JOIN public.profiles pr ON pr.id = f.author_id
    WHERE ev.kind = 'flash' AND pr.is_active AND NOT pr.is_blocked AND NOT public._is_hidden('flash', f.id)

    UNION ALL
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
