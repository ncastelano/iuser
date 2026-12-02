-- Rollback da migration 20261130000209 (privacidade do entregador). Volta o texto com os nomes dos produtos
-- para as corridas de loja novas. Os dados já corrigidos (contagem) não voltam sozinhos: só o texto daqui em diante.
begin;
DO $do$
DECLARE d text;
BEGIN
    SELECT pg_get_functiondef('public._start_order_delivery_dispatch(uuid)'::regprocedure) INTO d;
    d := replace(d,
        $x$SELECT public._order_courier_summary(o.id) INTO v_items;$x$,
        $x$SELECT string_agg(quantity || 'x ' || product_name, ', ') INTO v_items FROM public.order_items WHERE order_id = o.id;$x$);
    EXECUTE d;
END
$do$;
DROP FUNCTION IF EXISTS public._order_courier_summary(uuid);
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_handling_tags_check;
ALTER TABLE public.products DROP COLUMN IF EXISTS handling_tags;
commit;
