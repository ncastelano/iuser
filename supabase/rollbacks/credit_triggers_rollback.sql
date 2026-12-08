-- Rollback de 20261130000227_credit_triggers.sql
DROP TRIGGER IF EXISTS trg_credit_on_order_paid ON public.orders;
DROP TRIGGER IF EXISTS trg_credit_on_ride_completed ON public.ride_requests;
DROP FUNCTION IF EXISTS public.admin_credit_save(uuid, boolean, integer, jsonb);
DO $$ BEGIN IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'credit-earnings-tick') THEN PERFORM cron.unschedule('credit-earnings-tick'); END IF; END $$;
DROP FUNCTION IF EXISTS public.credit_earnings_tick();
DROP FUNCTION IF EXISTS public._credit_on_ride_completed();
DROP FUNCTION IF EXISTS public._credit_on_order_paid();
DROP FUNCTION IF EXISTS public._credit_customer_activity(uuid, uuid, numeric, text, timestamptz);
DROP FUNCTION IF EXISTS public.register_customer_source(text, text, text);
DROP TABLE IF EXISTS public.customer_attributions;
