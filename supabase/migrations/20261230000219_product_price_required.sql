-- 20261230000219_product_price_required.sql
-- Produto físico à venda precisa de valor, ou ser marcado como GRATUITO. Sem valor ele não pode ir ao carrinho.
--   price_unset = a loja não definiu valor (o botão vira "Entrar em contato")
--   is_free     = gratuito de propósito (preço 0 e pode ser pedido)
-- Trava no banco: _price_order_items recusa produto sem valor que não seja gratuito (create_store_order usa esta função).
-- Produtos físicos que já estavam com preço 0 passam a "sem valor" (a loja define o preço ou marca gratuito).
-- Digital com preço 0 é gratuito de verdade (o acesso sai por claim_free_digital, nunca pelo carrinho).

alter table public.products add column if not exists price_unset boolean not null default false;
alter table public.products add column if not exists is_free boolean not null default false;

update public.products set is_free = true
 where type = 'digital' and listing_type = 'sale' and price = 0 and is_free = false;

update public.products set price_unset = true
 where type = 'physical' and listing_type = 'sale' and price <= 0 and is_free = false and price_unset = false;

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
        -- produto sem valor não se compra: a pessoa entra em contato com a loja
        IF (pr.price_unset OR pr.price <= 0) AND NOT pr.is_free THEN
            RAISE EXCEPTION 'Este produto ainda não tem valor. Entre em contato com a loja.' USING HINT = 'product_without_price';
        END IF;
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

-- Novidade no Fórum (3.0.77)
insert into public.forum_releases (version, title, summary, added, improved, removed, released_at)
select '3.0.77', 'Produto precisa de valor',
       'Todo produto à venda precisa de preço, ou ser marcado como gratuito. Sem valor, o produto não vai para o carrinho e a pessoa entra em contato com a loja.',
       ARRAY['Botão Entrar em contato para produto sem valor'],
       ARRAY['Criar produto pede o preço (ou Gratuito) e avisa antes de criar sem valor'],
       ARRAY['Produto sem valor não aparece com R$ 0,00 nem com o botão de carrinho'],
       now() + interval '1 second'
where not exists (select 1 from public.forum_releases where version = '3.0.77');
