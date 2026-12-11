-- Volta o gatilho da primeira compra ao formato anterior (só ao mudar para paid, engolindo erros).
DROP TRIGGER IF EXISTS orders_first_purchase_grant_insert ON public.orders;
DROP TRIGGER IF EXISTS orders_first_purchase_grant ON public.orders;
CREATE TRIGGER orders_first_purchase_grant AFTER UPDATE OF status ON public.orders FOR EACH ROW WHEN (((new.status = 'paid'::text) AND (old.status IS DISTINCT FROM 'paid'::text) AND (new.buyer_id IS NOT NULL))) EXECUTE FUNCTION _first_purchase_grant();
