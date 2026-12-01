-- Desfaz a migration 20261130000180: remove as 17 chaves estrangeiras novas (os índices ficam; são inofensivos).
ALTER TABLE public.admin_manual_access_log DROP CONSTRAINT IF EXISTS admin_manual_access_log_profile_id_fkey;
ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS appointments_store_id_fkey;
ALTER TABLE public.carts DROP CONSTRAINT IF EXISTS carts_product_id_fkey;
ALTER TABLE public.commissions DROP CONSTRAINT IF EXISTS commissions_plan_id_fkey;
ALTER TABLE public.commissions DROP CONSTRAINT IF EXISTS commissions_subscription_id_fkey;
ALTER TABLE public.commissions DROP CONSTRAINT IF EXISTS commissions_wallet_transaction_id_fkey;
ALTER TABLE public.delivery_cycle_events DROP CONSTRAINT IF EXISTS delivery_cycle_events_order_id_fkey;
ALTER TABLE public.delivery_cycle_events DROP CONSTRAINT IF EXISTS delivery_cycle_events_store_id_fkey;
ALTER TABLE public.order_items DROP CONSTRAINT IF EXISTS order_items_product_id_fkey;
ALTER TABLE public.outdoor_bought_points DROP CONSTRAINT IF EXISTS outdoor_bought_points_purchase_id_fkey;
ALTER TABLE public.outdoor_multipliers DROP CONSTRAINT IF EXISTS outdoor_multipliers_purchase_id_fkey;
ALTER TABLE public.ride_offers DROP CONSTRAINT IF EXISTS ride_offers_order_id_fkey;
ALTER TABLE public.ride_offers DROP CONSTRAINT IF EXISTS ride_offers_store_id_fkey;
ALTER TABLE public.store_activity_push DROP CONSTRAINT IF EXISTS store_activity_push_store_id_fkey;
ALTER TABLE public.store_checkin_log DROP CONSTRAINT IF EXISTS store_checkin_log_profile_id_fkey;
ALTER TABLE public.store_checkin_log DROP CONSTRAINT IF EXISTS store_checkin_log_store_id_fkey;
ALTER TABLE public.store_slot_grants DROP CONSTRAINT IF EXISTS store_slot_grants_profile_id_fkey;
