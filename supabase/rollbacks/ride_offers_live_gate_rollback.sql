-- Desfaz a exigência de localização ao vivo na lista de corridas (volta à regra anterior).
DROP POLICY IF EXISTS ride_offers_select ON public.ride_offers;
CREATE POLICY ride_offers_select ON public.ride_offers FOR SELECT TO authenticated
    USING (NOT EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.id = ride_offers.id AND r.requester_id = auth.uid())
           AND public._offer_open_to(ride_offers.id, auth.uid())
           AND (ride_offers.order_id IS NULL OR public._cash_trust_ok(ride_offers.id, auth.uid())));
DROP FUNCTION IF EXISTS public._driver_live_ok();
