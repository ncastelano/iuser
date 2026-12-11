-- Ações que davam pontos no catálogo e não tinham gatilho de pagamento:
--  1) compartilhar publicação (missão compartilhar_publicacao, limite 5 por dia; 1 por produto e dia)
--  2) curtir publicação (missão curtida, limite 20 por dia; a própria publicação não conta)
--  3) avaliar serviço agendado (missão avaliar_loja_servico, limite 5 por dia; o dono não conta)
-- Falhas viram aviso no log, nunca somem em silêncio.

INSERT INTO public.gamification_rule_map (rule_code, mission_code)
VALUES ('compartilhar_publicacao', 'compartilhar_publicacao'),
       ('curtir_publicacao', 'curtida'),
       ('avaliar_servico', 'avaliar_loja_servico')
ON CONFLICT DO NOTHING;

-- 1) Compartilhar: o contador já limita a 1 por dia para quem está logado; pagamos no mesmo ponto.
CREATE OR REPLACE FUNCTION public.increment_product_share_count(p_product uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE v int;
        v_res jsonb;
BEGIN
    IF public._counter_allow('product_share', p_product, false) THEN
        UPDATE public.products SET share_count = COALESCE(share_count, 0) + 1 WHERE id = p_product RETURNING share_count INTO v;
        IF auth.uid() IS NOT NULL THEN
            BEGIN
                v_res := public.grant_promo_earning(auth.uid(), 'compartilhar_publicacao',
                                                    p_product::text || ':' || to_char(now() AT TIME ZONE 'America/Porto_Velho', 'YYYY-MM-DD'));
            EXCEPTION WHEN OTHERS THEN
                RAISE WARNING 'compartilhar % nao pagou: %', p_product, SQLERRM;
            END;
        END IF;
    ELSE
        SELECT share_count INTO v FROM public.products WHERE id = p_product;
    END IF;
    RETURN v;
END
$function$;

-- 2) Curtir publicação: quem curte paga; a própria publicação não conta.
CREATE OR REPLACE FUNCTION public._credit_on_publication_like()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_dono uuid;
    v_res jsonb;
BEGIN
    IF NEW.profile_id IS NULL OR NEW.publication_id IS NULL THEN
        RETURN NEW;
    END IF;
    SELECT COALESCE(p.owner_id, s.owner_id) INTO v_dono
    FROM public.products p
    LEFT JOIN public.stores s ON s.id = p.store_id
    WHERE p.id = NEW.publication_id;
    IF v_dono IS NULL OR v_dono = NEW.profile_id THEN
        RETURN NEW;
    END IF;
    BEGIN
        v_res := public.grant_promo_earning(NEW.profile_id, 'curtir_publicacao', NEW.id::text);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'curtida % nao pagou: %', NEW.id, SQLERRM;
    END;
    RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS trg_credit_on_publication_like ON public.likes;
CREATE TRIGGER trg_credit_on_publication_like
    AFTER INSERT ON public.likes
    FOR EACH ROW
    EXECUTE FUNCTION public._credit_on_publication_like();

-- 3) Avaliar serviço agendado: quem avalia (cliente) paga; o dono da loja não conta.
CREATE OR REPLACE FUNCTION public._credit_on_appointment_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_dono uuid;
    v_res jsonb;
BEGIN
    IF NEW.reviewer_id IS NULL THEN
        RETURN NEW;
    END IF;
    IF NEW.store_id IS NOT NULL THEN
        SELECT owner_id INTO v_dono FROM public.stores WHERE id = NEW.store_id;
    ELSE
        v_dono := NEW.reviewee_id;
    END IF;
    IF v_dono IS NULL OR v_dono = NEW.reviewer_id THEN
        RETURN NEW;
    END IF;
    BEGIN
        v_res := public.grant_promo_earning(NEW.reviewer_id, 'avaliar_servico', NEW.id::text);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'avaliacao % nao pagou: %', NEW.id, SQLERRM;
    END;
    RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS trg_credit_on_appointment_review ON public.appointment_reviews;
CREATE TRIGGER trg_credit_on_appointment_review
    AFTER INSERT ON public.appointment_reviews
    FOR EACH ROW
    EXECUTE FUNCTION public._credit_on_appointment_review();
