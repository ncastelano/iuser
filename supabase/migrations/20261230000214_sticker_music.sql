-- 20261230000214_sticker_music.sql
-- Figurinha de MÚSICA no flash: aponta para um produto digital de música ou álbum que existe (products.type = 'digital' e
-- digital_kind = 'musica' | 'album'). A regra é a mesma de src/modules/stickers/domain.ts (STICKER_KINDS / STICKER_REF_KINDS).
-- Só troca o corpo das duas funções (mesmo nome e assinatura): as CHECKs e os gatilhos existentes passam a valer com o tipo novo.
-- Rollback: supabase/rollbacks/sticker_music_rollback.sql

CREATE OR REPLACE FUNCTION public.stickers_valid(p jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
    SELECT p IS NULL OR (
        jsonb_typeof(p) = 'array' AND jsonb_array_length(p) <= 10 AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(p) e
            WHERE jsonb_typeof(e) <> 'object'
               OR (e->>'tipo') NOT IN ('mencao','perfil','loja','produto','musica','local','horario','texto')
               OR jsonb_typeof(e->'rotulo') IS DISTINCT FROM 'string'
               OR char_length(btrim(e->>'rotulo')) NOT BETWEEN 1 AND 80
               OR ((e->>'tipo') = 'texto' AND char_length(e->>'rotulo') > 60)
               OR jsonb_typeof(e->'x') IS DISTINCT FROM 'number' OR (e->>'x')::numeric NOT BETWEEN 0 AND 100
               OR jsonb_typeof(e->'y') IS DISTINCT FROM 'number' OR (e->>'y')::numeric NOT BETWEEN 0 AND 100
               OR jsonb_typeof(e->'escala') IS DISTINCT FROM 'number' OR (e->>'escala')::numeric NOT BETWEEN 0.5 AND 3
               OR jsonb_typeof(e->'rot') IS DISTINCT FROM 'number' OR (e->>'rot')::numeric NOT BETWEEN -180 AND 180
               OR ((e->>'tipo') IN ('mencao','perfil','loja','produto','musica')
                   AND (e->>'ref') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.stickers_refs_exist(p jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE e jsonb;
BEGIN
    IF p IS NULL THEN RETURN true; END IF;
    FOR e IN SELECT * FROM jsonb_array_elements(p) LOOP
        IF (e->>'tipo') IN ('mencao','perfil') THEN
            IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = (e->>'ref')::uuid) THEN RETURN false; END IF;
        ELSIF (e->>'tipo') = 'loja' THEN
            IF NOT EXISTS (SELECT 1 FROM public.stores WHERE id = (e->>'ref')::uuid) THEN RETURN false; END IF;
        ELSIF (e->>'tipo') = 'produto' THEN
            IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = (e->>'ref')::uuid) THEN RETURN false; END IF;
        ELSIF (e->>'tipo') = 'musica' THEN
            IF NOT EXISTS (SELECT 1 FROM public.products
                           WHERE id = (e->>'ref')::uuid AND type = 'digital' AND digital_kind IN ('musica','album')) THEN RETURN false; END IF;
        END IF;
    END LOOP;
    RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.stickers_refs_exist(jsonb) FROM PUBLIC, anon, authenticated;
