-- Corrida só aparece para motorista com a localização AO VIVO recente (até 10 min) e com o modo motorista ligado.
-- Antes a lista (ride_offers_select) não olhava a posição: com o modo ligado e sem GPS, a corrida aparecia mesmo assim.
-- Rollback: supabase/rollbacks/ride_offers_live_gate_rollback.sql.

CREATE OR REPLACE FUNCTION public._driver_live_ok() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.driver_pricing dp
        WHERE dp.driver_id = auth.uid()
          AND dp.driver_mode_active
          AND dp.live_location_sync
          AND dp.live_lat IS NOT NULL
          AND dp.live_updated_at > now() - interval '10 minutes'
    )
$$;
REVOKE ALL ON FUNCTION public._driver_live_ok() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._driver_live_ok() TO authenticated;

DROP POLICY IF EXISTS ride_offers_select ON public.ride_offers;
CREATE POLICY ride_offers_select ON public.ride_offers FOR SELECT TO authenticated
    USING (NOT EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.id = ride_offers.id AND r.requester_id = auth.uid())
           AND public._offer_open_to(ride_offers.id, auth.uid())
           AND (ride_offers.order_id IS NULL OR public._cash_trust_ok(ride_offers.id, auth.uid()))
           AND public._driver_live_ok());
