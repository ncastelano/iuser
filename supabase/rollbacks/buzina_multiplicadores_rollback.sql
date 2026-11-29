-- Rollback da 20261130000151 (buzina cobrada e multiplicadores do Outdoor). Cobranças já lançadas ficam no livro-caixa.
BEGIN;
DROP FUNCTION IF EXISTS public.get_multiplier_prices();
DROP FUNCTION IF EXISTS public.purchase_fulfill(uuid, text);
DROP FUNCTION IF EXISTS public.purchase_create_multiplier(text, text, uuid);
DROP FUNCTION IF EXISTS public._subject_belongs_to(text, uuid, uuid);
DROP TABLE IF EXISTS public.purchases;
DROP TABLE IF EXISTS public.outdoor_multipliers;
DROP TABLE IF EXISTS public.outdoor_multiplier_prices;
DROP FUNCTION IF EXISTS public._outdoor_multiplier(text, uuid);
-- get_outdoor volta à versão anterior (sem multiplicador): reaplicar a definição da migração 20261130000035 (outdoor)
DELETE FROM public.service_pricing WHERE service_type = 'buzina';
DROP INDEX IF EXISTS public.driver_postpaid_buzina_dedupe_idx;
ALTER TABLE public.driver_postpaid_charges DROP COLUMN IF EXISTS campaign_id;
COMMIT;
