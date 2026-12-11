-- Primeira compra: o gatilho passa a disparar também quando o pedido nasce pago (venda no balcão)
-- e deixa de engolir erros em silêncio (agora vira aviso no log do banco).
CREATE OR REPLACE FUNCTION public._first_purchase_grant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_res jsonb;
BEGIN
    v_res := public.grant_promo_earning(NEW.buyer_id, 'primeira_compra', 'ord:' || NEW.id::text);
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'primeira_compra falhou para o pedido %: %', NEW.id, SQLERRM;
    RETURN NEW;
END $function$;

DROP TRIGGER IF EXISTS orders_first_purchase_grant ON public.orders;
DROP TRIGGER IF EXISTS orders_first_purchase_grant_insert ON public.orders;
CREATE TRIGGER orders_first_purchase_grant_insert
    AFTER INSERT ON public.orders
    FOR EACH ROW
    WHEN (NEW.status = 'paid' AND NEW.buyer_id IS NOT NULL)
    EXECUTE FUNCTION public._first_purchase_grant();
CREATE TRIGGER orders_first_purchase_grant
    AFTER UPDATE OF status ON public.orders
    FOR EACH ROW
    WHEN (NEW.status = 'paid' AND OLD.status IS DISTINCT FROM 'paid' AND NEW.buyer_id IS NOT NULL)
    EXECUTE FUNCTION public._first_purchase_grant();
