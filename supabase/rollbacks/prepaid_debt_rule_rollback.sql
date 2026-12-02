-- Rollback da migration 20261130000212 (dívida do Pós-pago ao assinar o Pré-pago).
begin;
DROP FUNCTION IF EXISTS public._settle_debt_on_prepaid(uuid);
DROP FUNCTION IF EXISTS public.get_my_prepaid_debt_status();
DROP FUNCTION IF EXISTS public.get_prepaid_free_debt_limit();
DELETE FROM public.driver_postpaid_charges WHERE type = 'debt_forgiven';
ALTER TABLE public.driver_postpaid_charges DROP CONSTRAINT IF EXISTS driver_postpaid_charges_type_check;
ALTER TABLE public.driver_postpaid_charges ADD CONSTRAINT driver_postpaid_charges_type_check CHECK (type = ANY (ARRAY[
    'ride_fee','service_fee','order_fee','in_person_fee','product_fee','publication_fee','service_listing_fee',
    'schedule_activation_fee','appointment_fee','whatsapp_bot_message_fee','rental_listing_fee','club_payment_fee',
    'payment','buzina']::text[]));
ALTER TABLE public.postpaid_settings DROP COLUMN IF EXISTS prepaid_free_debt_limit;
commit;
