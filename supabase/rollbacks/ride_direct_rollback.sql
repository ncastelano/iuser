-- Desfaz ...249, ...250, ...251 e ...252 (corrida com preço fechado). Publique antes o código que não usa essas funções.
DO $do$ BEGIN PERFORM cron.unschedule('direct-rides-expire') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'direct-rides-expire'); END $do$;
UPDATE public.ride_requests SET status = 'cancelled' WHERE status = 'pending' AND direct_state IS NOT NULL;
DROP TRIGGER IF EXISTS ride_requests_guard_direct_insert ON public.ride_requests;
DROP TRIGGER IF EXISTS ride_applications_direct_guard ON public.ride_applications;
DROP TRIGGER IF EXISTS ride_messages_notify ON public.ride_messages;
DROP FUNCTION IF EXISTS public.trg_notify_ride_message(), public.guard_ride_direct_insert(), public.ride_applications_direct_guard(), public.get_my_direct_calls(), public.check_my_direct_call(uuid), public.expire_direct_calls(uuid),
    public.accept_direct_ride(uuid, numeric), public.decline_direct_ride(uuid), public.set_direct_price(uuid, numeric), public.choose_direct_driver(uuid, uuid, uuid, text, numeric),
    public.request_direct_ride(uuid, uuid, text, numeric, text, double precision, double precision, text, double precision, double precision, numeric, numeric, text, text),
    public._direct_notify_called(uuid), public._direct_notify_back(uuid, uuid, text), public.direct_available_drivers(uuid[]), public._direct_driver_block(uuid, uuid), public._direct_call_seconds(), public.set_show_face_to_passenger(boolean);
CREATE OR REPLACE FUNCTION public._offer_open_to(p_ride uuid, p_user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
    SELECT NOT EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.id = p_ride AND r.exclusive_until IS NOT NULL AND r.exclusive_until > now() AND NOT public._is_accepted_favorite(r.store_id, p_user))
$function$;
-- trg_notify_ride_application e trg_notify_ride_selected podem ficar: sem a marca 'iuser.direct_accept' são iguais às de antes.
DROP INDEX IF EXISTS public.ride_requests_direct_open_idx;
ALTER TABLE public.ride_requests DROP COLUMN IF EXISTS direct_price, DROP COLUMN IF EXISTS direct_state, DROP COLUMN IF EXISTS direct_set_at, DROP COLUMN IF EXISTS direct_declined_by, DROP COLUMN IF EXISTS direct_reason;
ALTER TABLE public.driver_pricing DROP COLUMN IF EXISTS show_face_to_passenger;
-- Os tipos ride_direct_* e ride_message ficam no CHECK de profile_notifications: não atrapalham e pode haver linhas que os usam.
