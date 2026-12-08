-- Novidades com IMAGENS (regra de publicação do Fórum, 08/12/2026): cada versão pode mostrar
-- até 6 imagens com legenda, para mostrar visualmente o que mudou.
-- - As imagens são enviadas pelo administrador (bucket posts, tipo post_image) e gravadas pela
--   função admin_forum_set_images. A função só aceita link que aponte para a PASTA do próprio
--   administrador (…/posts/<uid>/…), então ninguém publica imagem alheia nem link externo.
-- - Leitura pública (o fórum é público); escrita só por função de serviço. Sem acesso direto do app.
-- Rollback: supabase/rollbacks/forum_release_images_rollback.sql

CREATE TABLE IF NOT EXISTS public.forum_release_images (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    release_id  uuid NOT NULL REFERENCES public.forum_releases(id) ON DELETE CASCADE,
    image_url   text NOT NULL CHECK (char_length(image_url) BETWEEN 10 AND 500 AND image_url ~ '^https?://'),
    caption     text CHECK (caption IS NULL OR char_length(caption) <= 120),
    position    smallint NOT NULL DEFAULT 0 CHECK (position BETWEEN 0 AND 5),
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (release_id, position)
);
ALTER TABLE public.forum_release_images ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS forum_release_images_read ON public.forum_release_images;
CREATE POLICY forum_release_images_read ON public.forum_release_images FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON public.forum_release_images FROM PUBLIC;
GRANT SELECT ON public.forum_release_images TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_forum_set_images(p_release uuid, p_images jsonb, p_admin uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    img jsonb;
    i integer := 0;
    v_url text;
    v_caption text;
    v_prefix text := '/posts/' || p_admin::text || '/';
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE id = p_release) THEN
        RAISE EXCEPTION 'Novidade não encontrada' USING ERRCODE = 'P0002';
    END IF;
    IF jsonb_typeof(p_images) <> 'array' OR jsonb_array_length(p_images) > 6 THEN
        RAISE EXCEPTION 'Use de 0 a 6 imagens' USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.forum_release_images WHERE release_id = p_release;

    FOR img IN SELECT value FROM jsonb_array_elements(p_images) LOOP
        v_url := btrim(COALESCE(img->>'url', ''));
        v_caption := NULLIF(btrim(COALESCE(img->>'caption', '')), '');
        IF v_url !~ '^https?://' OR position(v_prefix IN v_url) = 0 THEN
            RAISE EXCEPTION 'Imagem fora da pasta do administrador' USING ERRCODE = '42501';
        END IF;
        INSERT INTO public.forum_release_images (release_id, image_url, caption, position)
        VALUES (p_release, v_url, left(v_caption, 120), i::smallint);
        i := i + 1;
    END LOOP;

    INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
    VALUES ('forum', 'release_images:' || p_release::text, NULL, to_jsonb(i), p_admin);
    RETURN i;
END
$$;
REVOKE ALL ON FUNCTION public.admin_forum_set_images(uuid, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_forum_set_images(uuid, jsonb, uuid) TO service_role;
