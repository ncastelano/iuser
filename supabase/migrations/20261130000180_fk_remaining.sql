-- Auditoria de 30/11/2026, item M7 (continuação): colunas *_id que apontam para uma tabela-pai e não tinham chave estrangeira.
-- Só entram as 17 cujas linhas JÁ apontam para registros que existem (0 órfãos, conferido no banco local em 30/11/2026).
-- NÃO entram (têm órfãos; criar a FK falha até o saneamento): follows.following_id (452), product_reviews.order_id (10.815),
-- delivery_proofs.order_id (100). orders.checkout_id e delivery_assignments.checkout_id também ficam de fora: não existe tabela
-- "checkouts" para apontar (é só um identificador de agrupamento).
-- Atualizada em 01/12 depois do erro em produção (ver comentários no corpo). Regras de exclusão: coluna que aceita nulo = SET NULL (o registro fica, sem o vínculo); coluna NOT NULL de registro
-- próprio da pessoa/loja = CASCADE; order_items.product_id = NO ACTION (histórico de venda não some por apagar produto).
-- Cada índice é criado antes da chave (IF NOT EXISTS). ATENÇÃO na produção: CREATE INDEX bloqueia escritas nessas tabelas
-- enquanto é criado; aplicar fora do horário de pico. Rollback: supabase/rollbacks/fk_remaining_rollback.sql
-- Cenários: supabase/tests/fk_remaining_scenarios.sql

-- Índices (uma por coluna)
CREATE INDEX IF NOT EXISTS admin_manual_access_log_profile_id_idx ON public.admin_manual_access_log (profile_id);
CREATE INDEX IF NOT EXISTS appointments_store_id_idx ON public.appointments (store_id);
CREATE INDEX IF NOT EXISTS carts_product_id_idx ON public.carts (product_id);
CREATE INDEX IF NOT EXISTS commissions_plan_id_idx ON public.commissions (plan_id);
CREATE INDEX IF NOT EXISTS commissions_subscription_id_idx ON public.commissions (subscription_id);
CREATE INDEX IF NOT EXISTS commissions_wallet_transaction_id_idx ON public.commissions (wallet_transaction_id);
CREATE INDEX IF NOT EXISTS delivery_cycle_events_order_id_idx ON public.delivery_cycle_events (order_id);
CREATE INDEX IF NOT EXISTS delivery_cycle_events_store_id_idx ON public.delivery_cycle_events (store_id);
CREATE INDEX IF NOT EXISTS order_items_product_id_idx ON public.order_items (product_id);
CREATE INDEX IF NOT EXISTS outdoor_bought_points_purchase_id_idx ON public.outdoor_bought_points (purchase_id);
CREATE INDEX IF NOT EXISTS outdoor_multipliers_purchase_id_idx ON public.outdoor_multipliers (purchase_id);
CREATE INDEX IF NOT EXISTS ride_offers_order_id_idx ON public.ride_offers (order_id);
CREATE INDEX IF NOT EXISTS ride_offers_store_id_idx ON public.ride_offers (store_id);
CREATE INDEX IF NOT EXISTS store_activity_push_store_id_idx ON public.store_activity_push (store_id);
CREATE INDEX IF NOT EXISTS store_checkin_log_profile_id_idx ON public.store_checkin_log (profile_id);
CREATE INDEX IF NOT EXISTS store_checkin_log_store_id_idx ON public.store_checkin_log (store_id);
CREATE INDEX IF NOT EXISTS store_slot_grants_profile_id_idx ON public.store_slot_grants (profile_id);

-- Chaves estrangeiras (falha se alguma linha já estiver órfã: a migration para inteira, por design)
ALTER TABLE public.admin_manual_access_log ADD CONSTRAINT admin_manual_access_log_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.stores(id) ON DELETE SET NULL;
CREATE SCHEMA IF NOT EXISTS saneamento;
-- Produção (01/12/2026): 19 carrinhos apontam para produtos apagados. Carrinho é temporário: guardamos cópia e apagamos só estes.
CREATE TABLE IF NOT EXISTS saneamento.carts_orfaos_20261201 AS
  SELECT c.* FROM public.carts c WHERE c.product_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = c.product_id);
REVOKE ALL ON saneamento.carts_orfaos_20261201 FROM PUBLIC, anon, authenticated;
DELETE FROM public.carts c WHERE c.product_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = c.product_id);
ALTER TABLE public.carts ADD CONSTRAINT carts_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;
ALTER TABLE public.commissions ADD CONSTRAINT commissions_plan_id_fkey FOREIGN KEY (plan_id) REFERENCES public.plans(id) ON DELETE SET NULL;
ALTER TABLE public.commissions ADD CONSTRAINT commissions_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES public.subscriptions(id) ON DELETE SET NULL;
ALTER TABLE public.commissions ADD CONSTRAINT commissions_wallet_transaction_id_fkey FOREIGN KEY (wallet_transaction_id) REFERENCES public.wallet_transactions(id) ON DELETE SET NULL;
ALTER TABLE public.delivery_cycle_events ADD CONSTRAINT delivery_cycle_events_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE public.delivery_cycle_events ADD CONSTRAINT delivery_cycle_events_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.stores(id) ON DELETE SET NULL;
-- order_items.product_id NÃO recebe chave: produção tem 22 itens de pedido de produtos apagados (histórico de venda). Ver migration ...184.
ALTER TABLE public.outdoor_bought_points ADD CONSTRAINT outdoor_bought_points_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES public.purchases(id) ON DELETE SET NULL;
ALTER TABLE public.outdoor_multipliers ADD CONSTRAINT outdoor_multipliers_purchase_id_fkey FOREIGN KEY (purchase_id) REFERENCES public.purchases(id) ON DELETE SET NULL;
ALTER TABLE public.ride_offers ADD CONSTRAINT ride_offers_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
ALTER TABLE public.ride_offers ADD CONSTRAINT ride_offers_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.stores(id) ON DELETE SET NULL;
ALTER TABLE public.store_activity_push ADD CONSTRAINT store_activity_push_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.stores(id) ON DELETE CASCADE;
ALTER TABLE public.store_checkin_log ADD CONSTRAINT store_checkin_log_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE public.store_checkin_log ADD CONSTRAINT store_checkin_log_store_id_fkey FOREIGN KEY (store_id) REFERENCES public.stores(id) ON DELETE CASCADE;
ALTER TABLE public.store_slot_grants ADD CONSTRAINT store_slot_grants_profile_id_fkey FOREIGN KEY (profile_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
