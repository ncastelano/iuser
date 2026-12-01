-- Desfaz a ...184: recria a chave de order_items.product_id. FALHA se houver itens órfãos (esperado em produção).
ALTER TABLE public.order_items ADD CONSTRAINT order_items_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id);
