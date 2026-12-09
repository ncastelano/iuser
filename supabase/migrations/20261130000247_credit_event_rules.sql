-- Regras de crédito por AÇÃO (ligadas no banco, decisão do dono 09/12/2026).
-- Cada ação com evento real no banco paga pelo mesmo motor de sempre (grant_promo_earning):
-- teto diário e mensal por regra, teto diário/mensal geral, orçamento e "uma vez por referência".
-- Ação sem evento no banco (visitar perfil, ver radar, responder pedido...) NÃO entra aqui.
-- Os gatilhos NUNCA bloqueiam a ação da pessoa: qualquer erro de crédito é engolido.
-- Rollback: supabase/rollbacks/credit_event_rules_rollback.sql

-- 1) Regras (valores em centavos; limites por pessoa e por dia; idempotente)
INSERT INTO public.credit_earning_rules (code, label, amount_cents, once_per_profile, sort_order, daily_limit, monthly_limit, recurring, referral) VALUES
    ('curtir_flash',        'Curtir 1 Flash',                                   1,  false, 50, 3,    NULL, false, false),
    ('comentar_flash',      'Comentar em 1 Flash',                              1,  false, 51, 3,    NULL, false, false),
    ('seguir_pessoa',       'Seguir 1 pessoa ou loja',                          1,  false, 52, 3,    NULL, false, false),
    ('avaliar_compra',      'Avaliar 1 compra ou corrida',                      5,  false, 53, NULL, NULL, false, false),
    ('corrida_concluida',   'Fazer 1 corrida concluída',                        20, false, 54, NULL, NULL, false, false),
    ('avaliacao_5_estrelas','Receber 1 avaliação de 5 estrelas',                25, false, 55, NULL, NULL, false, false)
ON CONFLICT (code) DO NOTHING;

-- 2) Curtir / comentar em flash (quem curtiu ou comentou ganha; não conta a própria publicação)
CREATE OR REPLACE FUNCTION public._credit_on_flash_like()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM public.flashes f WHERE f.id = NEW.flash_id AND f.author_id = NEW.profile_id) THEN
            PERFORM public.grant_promo_earning(NEW.profile_id, 'curtir_flash', NEW.flash_id::text);
        END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_credit_on_flash_like ON public.flash_likes;
CREATE TRIGGER trg_credit_on_flash_like AFTER INSERT ON public.flash_likes FOR EACH ROW EXECUTE FUNCTION public._credit_on_flash_like();

CREATE OR REPLACE FUNCTION public._credit_on_flash_comment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM public.flashes f WHERE f.id = NEW.flash_id AND f.author_id = NEW.author_id) THEN
            PERFORM public.grant_promo_earning(NEW.author_id, 'comentar_flash', NEW.id::text);
        END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_credit_on_flash_comment ON public.flash_comments;
CREATE TRIGGER trg_credit_on_flash_comment AFTER INSERT ON public.flash_comments FOR EACH ROW EXECUTE FUNCTION public._credit_on_flash_comment();

-- 3) Seguir pessoa ou loja (quem segue ganha; nunca seguir a si mesmo)
CREATE OR REPLACE FUNCTION public._credit_on_follow()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    BEGIN
        IF NEW.follower_id IS NOT NULL AND NEW.follower_id IS DISTINCT FROM NEW.following_id THEN
            PERFORM public.grant_promo_earning(NEW.follower_id, 'seguir_pessoa', NEW.following_id::text);
        END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_credit_on_follow ON public.follows;
CREATE TRIGGER trg_credit_on_follow AFTER INSERT ON public.follows FOR EACH ROW EXECUTE FUNCTION public._credit_on_follow();

-- 4) Avaliação de compra (produto): quem avalia ganha; quem recebe 5 estrelas (dono da loja) também
CREATE OR REPLACE FUNCTION public._credit_on_product_review()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_owner uuid;
BEGIN
    BEGIN
        IF NEW.profile_id IS NOT NULL THEN
            PERFORM public.grant_promo_earning(NEW.profile_id, 'avaliar_compra', NEW.id::text);
        END IF;
        IF NEW.rating = 5 AND NEW.store_id IS NOT NULL THEN
            SELECT s.owner_id INTO v_owner FROM public.stores s WHERE s.id = NEW.store_id;
            IF v_owner IS NOT NULL AND v_owner IS DISTINCT FROM NEW.profile_id THEN
                PERFORM public.grant_promo_earning(v_owner, 'avaliacao_5_estrelas', 'prod:' || NEW.id::text);
            END IF;
        END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_credit_on_product_review ON public.product_reviews;
CREATE TRIGGER trg_credit_on_product_review AFTER INSERT ON public.product_reviews FOR EACH ROW EXECUTE FUNCTION public._credit_on_product_review();

-- 5) Avaliação de corrida: quem avalia ganha; quem recebe 5 estrelas também
CREATE OR REPLACE FUNCTION public._credit_on_ride_review()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    BEGIN
        IF NEW.reviewer_id IS NOT NULL THEN
            PERFORM public.grant_promo_earning(NEW.reviewer_id, 'avaliar_compra', 'corrida:' || NEW.id::text);
        END IF;
        IF NEW.rating = 5 AND NEW.reviewee_id IS NOT NULL AND NEW.reviewee_id IS DISTINCT FROM NEW.reviewer_id THEN
            PERFORM public.grant_promo_earning(NEW.reviewee_id, 'avaliacao_5_estrelas', 'corrida:' || NEW.id::text);
        END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_credit_on_ride_review ON public.ride_reviews;
CREATE TRIGGER trg_credit_on_ride_review AFTER INSERT ON public.ride_reviews FOR EACH ROW EXECUTE FUNCTION public._credit_on_ride_review();

-- 6) Corrida concluída: quem pediu ganha (além do que já era pago ao cliente novo)
CREATE OR REPLACE FUNCTION public._credit_on_ride_completed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF NEW.requester_id IS NULL THEN RETURN NEW; END IF;
    PERFORM public._credit_customer_activity(NEW.requester_id, NEW.driver_id,
        COALESCE(NEW.agreed_price, NEW.offered_price), NEW.id::text, now());
    BEGIN
        PERFORM public.grant_promo_earning(NEW.requester_id, 'corrida_concluida', NEW.id::text);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    RETURN NEW;
END
$$;

-- Uso interno: quem chama é o gatilho; a função do motor já é restrita ao servidor
REVOKE ALL ON FUNCTION public._credit_on_flash_like() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._credit_on_flash_comment() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._credit_on_follow() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._credit_on_product_review() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._credit_on_ride_review() FROM PUBLIC, anon, authenticated;
