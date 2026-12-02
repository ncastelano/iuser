-- iUser — privacidade do entregador (decisão de 02/12/2026): o entregador NÃO vê o nome dos produtos do pedido.
-- Ele vê, em 3 níveis:
--   1) sempre: quantos itens (ex.: "3 itens");
--   2) quando o manuseio exige: cuidados por produto (frágil, refrigerado, bebida alcoólica, medicamento controlado);
--   3) a lista completa: só a LOJA, no painel dela (nada muda ali: a loja lê order_items direto).
-- Origem: o texto gravado em ride_requests.object_description (e copiado para ride_offers) passa a ser o resumo.
-- Dados antigos de corridas de loja também são corrigidos. Rollback: supabase/rollbacks/courier_privacy_levels_rollback.sql

-- cuidados por produto, escolhidos pela loja (vazio = nenhum)
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS handling_tags text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_handling_tags_check;
ALTER TABLE public.products ADD CONSTRAINT products_handling_tags_check
    CHECK (handling_tags <@ ARRAY['fragil', 'refrigerado', 'alcool', 'controlado']::text[]);
GRANT UPDATE (handling_tags) ON public.products TO authenticated;

-- resumo para o entregador: quantidade e cuidados, nunca nomes
CREATE OR REPLACE FUNCTION public._order_courier_summary(p_order uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    n integer;
    cuidados text;
BEGIN
    SELECT coalesce(sum(oi.quantity), 0)::int INTO n FROM public.order_items oi WHERE oi.order_id = p_order;
    SELECT string_agg(t, ' · ' ORDER BY t) INTO cuidados FROM (
        SELECT DISTINCT CASE x
                 WHEN 'fragil' THEN 'Frágil'
                 WHEN 'refrigerado' THEN 'Refrigerado'
                 WHEN 'alcool' THEN 'Bebida alcoólica (conferir a idade)'
                 WHEN 'controlado' THEN 'Medicamento controlado'
               END AS t
          FROM public.order_items oi
          JOIN public.products p ON p.id = oi.product_id
         CROSS JOIN LATERAL unnest(p.handling_tags) AS x
         WHERE oi.order_id = p_order
    ) z;
    RETURN n::text || CASE WHEN n = 1 THEN ' item' ELSE ' itens' END || coalesce(' · ' || cuidados, '');
END
$$;
REVOKE ALL ON FUNCTION public._order_courier_summary(uuid) FROM PUBLIC, anon, authenticated;

-- o despacho passa a gravar o resumo (a função é a mesma; só troca o trecho dos itens)
DO $do$
DECLARE d text;
BEGIN
    SELECT pg_get_functiondef('public._start_order_delivery_dispatch(uuid)'::regprocedure) INTO d;
    IF position('SELECT string_agg(quantity || ''x '' || product_name, '', '') INTO v_items FROM public.order_items WHERE order_id = o.id;' IN d) = 0 THEN
        RAISE EXCEPTION 'trecho dos itens não encontrado em _start_order_delivery_dispatch';
    END IF;
    d := replace(d,
        $x$SELECT string_agg(quantity || 'x ' || product_name, ', ') INTO v_items FROM public.order_items WHERE order_id = o.id;$x$,
        $x$SELECT public._order_courier_summary(o.id) INTO v_items;$x$);
    EXECUTE d;
END
$do$;

-- corrige as corridas de loja que já existem (abertas e antigas): o entregador deixa de ver os nomes
UPDATE public.ride_requests r
   SET object_description = left('Pedido da loja ' || s.name || ': ' || public._order_courier_summary(r.order_id), 300)
  FROM public.stores s
 WHERE r.order_id IS NOT NULL AND s.id = r.store_id AND r.object_description IS NOT NULL;

UPDATE public.ride_offers o
   SET object_description = r.object_description
  FROM public.ride_requests r
 WHERE r.id = o.id AND r.order_id IS NOT NULL AND o.object_description IS DISTINCT FROM r.object_description;
