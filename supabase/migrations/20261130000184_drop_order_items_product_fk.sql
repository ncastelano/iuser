-- 01/12/2026: a chave order_items_product_id_fkey foi tirada da migration ...180 (produção tem 22 itens de pedido de produtos apagados;
-- é histórico de venda e não pode ser apagado). No staging ela já existia; esta migration a remove. Em produção é um no-op.
-- Rollback: supabase/rollbacks/drop_order_items_product_fk_rollback.sql (recria a chave só se não houver órfãos).
ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS order_items_product_id_fkey;
