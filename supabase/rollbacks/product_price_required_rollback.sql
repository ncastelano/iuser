-- Desfaz 20261230000219: volta a função de preço sem a trava de "sem valor". As colunas price_unset e is_free ficam (não atrapalham).
-- A novidade 3.0.77 fica (histórico do Fórum). Produtos marcados como sem valor deixam de ser bloqueados no carrinho.
create or replace function public._price_order_items(p_store uuid, p_items jsonb, p_allow_addons boolean)
 returns table(product_id uuid, product_name text, quantity integer, unit_price numeric, total_price numeric, comment text, addons jsonb)
 language plpgsql
 stable
 security definer
 set search_path to 'public'
as $function$
DECLARE
    it jsonb;
    pr public.products;
    ad jsonb;
    ar record;
    v_qty integer;
    v_addons jsonb;
    v_addon_sum numeric;
BEGIN
    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Seu carrinho está vazio';
    END IF;
    IF jsonb_array_length(p_items) > 100 THEN RAISE EXCEPTION 'Itens demais no pedido'; END IF;
    FOR it IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        SELECT * INTO pr FROM public.products WHERE id = NULLIF(it->>'product_id', '')::uuid AND store_id = p_store AND is_active;
        IF NOT FOUND THEN RAISE EXCEPTION 'Produto indisponível nesta loja'; END IF;
        v_qty := COALESCE(NULLIF(it->>'quantity', '')::integer, 0);
        IF v_qty < 1 OR v_qty > 1000 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
        v_addons := '[]'::jsonb;
        v_addon_sum := 0;
        IF p_allow_addons AND jsonb_typeof(it->'addons') = 'array' THEN
            FOR ad IN SELECT * FROM jsonb_array_elements(it->'addons') LOOP
                SELECT pa.id, pa.name, pa.price INTO ar FROM public.product_addons pa
                 WHERE pa.id = NULLIF(ad->>'id', '')::uuid AND pa.product_id = pr.id AND pa.is_active;
                IF NOT FOUND THEN RAISE EXCEPTION 'Adicional indisponível'; END IF;
                v_addons := v_addons || jsonb_build_array(jsonb_build_object('id', ar.id, 'name', ar.name, 'price', ar.price));
                v_addon_sum := v_addon_sum + ar.price;
            END LOOP;
        END IF;
        product_id := pr.id;
        product_name := pr.name;
        quantity := v_qty;
        unit_price := pr.price + v_addon_sum;
        total_price := (pr.price + v_addon_sum) * v_qty;
        comment := left(NULLIF(btrim(COALESCE(it->>'comment', '')), ''), 500);
        addons := CASE WHEN jsonb_array_length(v_addons) > 0 THEN v_addons ELSE NULL END;
        RETURN NEXT;
    END LOOP;
END;
$function$;
