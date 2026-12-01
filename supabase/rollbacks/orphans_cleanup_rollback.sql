-- Desfaz a migration 20261130000181: remove as 3 chaves novas, devolve os dados dos backups e volta o NOT NULL.
-- Use só em emergência. Os backups ficam no schema saneamento (não o apague antes de confirmar o rollback).
ALTER TABLE public.follows DROP CONSTRAINT IF EXISTS follows_following_id_fkey;
ALTER TABLE public.product_reviews DROP CONSTRAINT IF EXISTS product_reviews_order_id_fkey;
ALTER TABLE public.delivery_proofs DROP CONSTRAINT IF EXISTS delivery_proofs_order_id_fkey;
DROP INDEX IF EXISTS public.delivery_proofs_order_id_idx;
INSERT INTO public.follows SELECT * FROM saneamento.follows_orfaos_20261201 ON CONFLICT DO NOTHING;
UPDATE public.product_reviews r SET order_id = b.order_id FROM saneamento.reviews_order_20261201 b WHERE r.id = b.id;
UPDATE public.delivery_proofs d SET order_id = b.order_id FROM saneamento.proofs_order_20261201 b WHERE d.ride_id = b.ride_id;
ALTER TABLE public.delivery_proofs ALTER COLUMN order_id SET NOT NULL;
