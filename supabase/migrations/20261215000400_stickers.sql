-- Figurinhas das publicações (flash e publicações): a pessoa coloca menção, perfil, loja, produto, local, horário ou texto livre
-- na imagem, onde quiser. Guardadas como lista JSON na própria publicação.
-- Regra do banco (a mesma de src/modules/stickers/domain.ts): até 10 figurinhas; cada uma com tipo conhecido, rótulo, posição 0–100,
-- escala 0,5–3 e rotação −180…180; quem tem referência (menção/perfil → profiles, loja → stores, produto → products) tem que apontar para
-- um registro que existe. A coluna é PÚBLICA de propósito (o feed lê direto, como o resto da publicação) — não guarda dado pessoal.
-- Rollback: supabase/rollbacks/stickers_rollback.sql

CREATE OR REPLACE FUNCTION public.stickers_valid(p jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
    SELECT p IS NULL OR (
        jsonb_typeof(p) = 'array' AND jsonb_array_length(p) <= 10 AND NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(p) e
            WHERE jsonb_typeof(e) <> 'object'
               OR (e->>'tipo') NOT IN ('mencao','perfil','loja','produto','local','horario','texto')
               OR jsonb_typeof(e->'rotulo') IS DISTINCT FROM 'string'
               OR char_length(btrim(e->>'rotulo')) NOT BETWEEN 1 AND 80
               OR ((e->>'tipo') = 'texto' AND char_length(e->>'rotulo') > 60)
               OR jsonb_typeof(e->'x') IS DISTINCT FROM 'number' OR (e->>'x')::numeric NOT BETWEEN 0 AND 100
               OR jsonb_typeof(e->'y') IS DISTINCT FROM 'number' OR (e->>'y')::numeric NOT BETWEEN 0 AND 100
               OR jsonb_typeof(e->'escala') IS DISTINCT FROM 'number' OR (e->>'escala')::numeric NOT BETWEEN 0.5 AND 3
               OR jsonb_typeof(e->'rot') IS DISTINCT FROM 'number' OR (e->>'rot')::numeric NOT BETWEEN -180 AND 180
               OR ((e->>'tipo') IN ('mencao','perfil','loja','produto')
                   AND (e->>'ref') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
        )
    );
$$;

-- confere se a referência existe (perfil/menção → profiles, loja → stores, produto → products)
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
        END IF;
    END LOOP;
    RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.stickers_refs_exist(jsonb) FROM PUBLIC, anon, authenticated;

ALTER TABLE public.flashes ADD COLUMN IF NOT EXISTS stickers jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS stickers jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.flashes DROP CONSTRAINT IF EXISTS flashes_stickers_valid;
ALTER TABLE public.flashes ADD CONSTRAINT flashes_stickers_valid CHECK (public.stickers_valid(stickers));
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_stickers_valid;
ALTER TABLE public.products ADD CONSTRAINT products_stickers_valid CHECK (public.stickers_valid(stickers));

CREATE OR REPLACE FUNCTION public.stickers_check_refs() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.stickers IS DISTINCT FROM OLD.stickers AND NOT public.stickers_refs_exist(NEW.stickers) THEN
        RAISE EXCEPTION 'Uma figurinha aponta para algo que não existe mais.' USING ERRCODE = '23514', HINT = 'stickers_ref_missing';
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS flashes_stickers_refs ON public.flashes;
CREATE TRIGGER flashes_stickers_refs BEFORE INSERT OR UPDATE OF stickers ON public.flashes
    FOR EACH ROW EXECUTE FUNCTION public.stickers_check_refs();
DROP TRIGGER IF EXISTS products_stickers_refs ON public.products;
CREATE TRIGGER products_stickers_refs BEFORE INSERT OR UPDATE OF stickers ON public.products
    FOR EACH ROW EXECUTE FUNCTION public.stickers_check_refs();
