-- Liga as três missões que faltavam (só XP, níveis 3 a 7):
--  1) publicar conteúdo: qualquer publicação criada (pessoa, loja, serviço ou digital); uma vez por nível.
--  2) indicar usuário ativo: a pessoa que indicou ganha quando o indicado faz a primeira compra paga.
--  3) convidar loja aprovada: quem convidou ganha quando a loja do convidado tem a primeira venda paga;
--     uma vez por loja. Falhas viram aviso no log.

INSERT INTO public.gamification_rule_map (rule_code, mission_code)
VALUES ('publicar_conteudo', 'publicar_conteudo'),
       ('indicar_usuario_ativo', 'indicar_usuario_ativo'),
       ('convidar_loja_aprovada', 'convidar_loja_aprovada')
ON CONFLICT DO NOTHING;

-- 1) Publicar conteúdo
CREATE OR REPLACE FUNCTION public._credit_on_publish_content()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_autor uuid;
    v_res jsonb;
BEGIN
    IF NEW.store_id IS NOT NULL THEN
        SELECT owner_id INTO v_autor FROM public.stores WHERE id = NEW.store_id;
    ELSE
        v_autor := NEW.owner_id;
    END IF;
    IF v_autor IS NULL THEN
        RETURN NEW;
    END IF;
    BEGIN
        v_res := public.grant_promo_earning(v_autor, 'publicar_conteudo', NEW.id::text);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'publicacao % nao pagou: %', NEW.id, SQLERRM;
    END;
    RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS trg_credit_on_publish_content ON public.products;
CREATE TRIGGER trg_credit_on_publish_content
    AFTER INSERT ON public.products
    FOR EACH ROW
    EXECUTE FUNCTION public._credit_on_publish_content();

-- 2) e 3) Ao virar pago pela primeira vez: quem indicou o comprador e quem convidou a loja são avisados
-- pelas missões de indicação e convite.
CREATE OR REPLACE FUNCTION public._credit_on_first_paid_order()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_upline uuid;
    v_dono_loja uuid;
    v_convidador uuid;
    v_primeira boolean;
    v_res jsonb;
BEGIN
    IF NEW.buyer_id IS NULL OR NEW.status <> 'paid' THEN
        RETURN NEW;
    END IF;

    -- Só a primeira compra paga do comprador conta como "usuário ativo".
    SELECT COUNT(*) = 0 INTO v_primeira FROM public.orders
    WHERE buyer_id = NEW.buyer_id AND status = 'paid' AND id <> NEW.id;
    IF v_primeira THEN
        SELECT upline_id INTO v_upline FROM public.profiles WHERE id = NEW.buyer_id;
        IF v_upline IS NOT NULL AND v_upline <> NEW.buyer_id THEN
            BEGIN
                v_res := public.grant_promo_earning(v_upline, 'indicar_usuario_ativo', NEW.buyer_id::text);
            EXCEPTION WHEN OTHERS THEN
                RAISE WARNING 'indicacao % nao pagou: %', NEW.buyer_id, SQLERRM;
            END;
        END IF;
    END IF;

    -- Primeira venda paga da loja: quem convidou o dono da loja recebe, uma vez por loja.
    IF NEW.store_id IS NOT NULL THEN
        SELECT s.owner_id INTO v_dono_loja FROM public.stores s WHERE s.id = NEW.store_id;
        SELECT COUNT(*) = 0 INTO v_primeira FROM public.orders
        WHERE store_id = NEW.store_id AND status = 'paid' AND id <> NEW.id;
        IF v_primeira AND v_dono_loja IS NOT NULL THEN
            SELECT upline_id INTO v_convidador FROM public.profiles WHERE id = v_dono_loja;
            IF v_convidador IS NOT NULL AND v_convidador <> v_dono_loja THEN
                BEGIN
                    v_res := public.grant_promo_earning(v_convidador, 'convidar_loja_aprovada', NEW.store_id::text);
                EXCEPTION WHEN OTHERS THEN
                    RAISE WARNING 'convite de loja % nao pagou: %', NEW.store_id, SQLERRM;
                END;
            END IF;
        END IF;
    END IF;
    RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS trg_credit_on_first_paid_order ON public.orders;
CREATE TRIGGER trg_credit_on_first_paid_order
    AFTER UPDATE OF status ON public.orders
    FOR EACH ROW
    WHEN (NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid')
    EXECUTE FUNCTION public._credit_on_first_paid_order();
