-- 20261130000162 — LINKS PESSOAIS NÃO VÃO PARA LUGAR PÚBLICO (29/11/2026).
-- O link "Acompanhe minha corrida" (/acompanhar-corrida/<segredo>) mostra a posição AO VIVO de quem está na corrida, e o link do
-- entregador (/entregador/<segredo>) dá acesso às entregas da loja. Eles são para mandar a UMA pessoa (conversa), nunca para o
-- Social, as publicações, o Flash, as comunidades ou comentários: foi visto um "Acompanhe minha corrida" publicado no Social.
--   1) _has_private_link(texto): o texto cita um desses links?
--   2) gatilhos que RECUSAM (HINT private_link) gravar um desses links em publicação/produto, comunidade, Flash, comentários e avaliações
--   3) limpeza do que já vazou: a corrida cujo segredo apareceu em lugar público ganha um SEGREDO NOVO (o link publicado para de
--      funcionar) e a publicação com o link é APAGADA (decisão do dono, 29/11/2026: "deletar o rastro"; na produção eram 2, da mesma
--      corrida de teste, já concluída). Curtidas e comentários dela saem junto (as chaves estrangeiras de sempre).
-- Rollback: supabase/rollbacks/private_links_guard_rollback.sql (tira os gatilhos e a função; a troca de segredo e as publicações
-- apagadas NÃO voltam, de propósito).

CREATE OR REPLACE FUNCTION public._has_private_link(p_text text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
AS $$
    SELECT coalesce(p_text, '') ~* '/(acompanhar-corrida|entregador)/[A-Za-z0-9_-]{8,}'
$$;

CREATE OR REPLACE FUNCTION public._refuse_private_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
    v_cols text[] := TG_ARGV;
    v_col text;
    v_val text;
BEGIN
    FOREACH v_col IN ARRAY v_cols LOOP
        EXECUTE format('SELECT ($1).%I::text', v_col) INTO v_val USING NEW;
        IF public._has_private_link(v_val) THEN
            RAISE EXCEPTION 'Este link é pessoal (acompanhar a corrida ou do entregador). Mande numa conversa, não em lugar público.'
                USING ERRCODE = '23514', HINT = 'private_link';
        END IF;
    END LOOP;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_refuse_private_link ON public.products;
CREATE TRIGGER products_refuse_private_link BEFORE INSERT OR UPDATE OF name, description ON public.products
    FOR EACH ROW EXECUTE FUNCTION public._refuse_private_link('name', 'description');

DROP TRIGGER IF EXISTS community_messages_refuse_private_link ON public.community_messages;
CREATE TRIGGER community_messages_refuse_private_link BEFORE INSERT OR UPDATE OF content ON public.community_messages
    FOR EACH ROW EXECUTE FUNCTION public._refuse_private_link('content');

DROP TRIGGER IF EXISTS flashes_refuse_private_link ON public.flashes;
CREATE TRIGGER flashes_refuse_private_link BEFORE INSERT OR UPDATE OF content ON public.flashes
    FOR EACH ROW EXECUTE FUNCTION public._refuse_private_link('content');

DROP TRIGGER IF EXISTS flash_comments_refuse_private_link ON public.flash_comments;
CREATE TRIGGER flash_comments_refuse_private_link BEFORE INSERT OR UPDATE OF content ON public.flash_comments
    FOR EACH ROW EXECUTE FUNCTION public._refuse_private_link('content');

DROP TRIGGER IF EXISTS comments_refuse_private_link ON public.comments;
CREATE TRIGGER comments_refuse_private_link BEFORE INSERT OR UPDATE OF content ON public.comments
    FOR EACH ROW EXECUTE FUNCTION public._refuse_private_link('content');

DROP TRIGGER IF EXISTS product_reviews_refuse_private_link ON public.product_reviews;
CREATE TRIGGER product_reviews_refuse_private_link BEFORE INSERT OR UPDATE OF comment ON public.product_reviews
    FOR EACH ROW EXECUTE FUNCTION public._refuse_private_link('comment');

-- ===== limpeza do que já vazou =====
DO $$
DECLARE
    v_rides int := 0;
    v_pubs int := 0;
BEGIN
    -- 1) corridas cujo segredo aparece em lugar público: segredo novo (o link publicado deixa de abrir)
    WITH leaked AS (
        SELECT DISTINCT (regexp_match(t, '/acompanhar-corrida/([A-Za-z0-9_-]{8,})'))[1] AS token
          FROM (
              SELECT coalesce(name, '') || ' ' || coalesce(description, '') AS t FROM public.products
              UNION ALL SELECT content FROM public.community_messages
              UNION ALL SELECT content FROM public.flashes
              UNION ALL SELECT content FROM public.flash_comments
              UNION ALL SELECT content FROM public.comments
              UNION ALL SELECT comment FROM public.product_reviews
          ) s
         WHERE public._has_private_link(t)
    )
    UPDATE public.ride_requests r
       SET share_token = substr(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 1, 40)
      FROM leaked
     WHERE leaked.token IS NOT NULL AND r.share_token = leaked.token;
    GET DIAGNOSTICS v_rides = ROW_COUNT;

    -- 2) publicações com o link: APAGADAS (só publicação; produto de loja com um desses links, se houver, só sai do ar)
    DELETE FROM public.products
     WHERE listing_type = 'publication'
       AND public._has_private_link(coalesce(name, '') || ' ' || coalesce(description, ''));
    GET DIAGNOSTICS v_pubs = ROW_COUNT;
    UPDATE public.products SET is_active = false
     WHERE listing_type IS DISTINCT FROM 'publication' AND is_active IS DISTINCT FROM false
       AND public._has_private_link(coalesce(name, '') || ' ' || coalesce(description, ''));

    RAISE NOTICE 'links pessoais: % corrida(s) com segredo novo, % publicação(ões) apagada(s)', v_rides, v_pubs;
END $$;
