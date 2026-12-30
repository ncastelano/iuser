-- 20261230000255_campaign_drivers_without_pix.sql
-- Admin → Buzina ganha o público "Motoristas sem Pix": quem tem veículo e ainda não cadastrou a chave (...254 os tira da lista de carros).
-- Só acrescenta um público; nada é enviado por esta migration. Loja não pode usar este público (_campaign_check_sender).
-- Rollback: supabase/rollbacks/campaign_drivers_without_pix_rollback.sql
ALTER TABLE public.push_campaigns DROP CONSTRAINT IF EXISTS push_campaigns_audience_check;
ALTER TABLE public.push_campaigns ADD CONSTRAINT push_campaigns_audience_check CHECK (audience IN ('all','lojistas','motoristas_sem_pix','people','store_followers','store_customers'));
ALTER TABLE public.push_campaigns DROP CONSTRAINT IF EXISTS push_campaigns_store_audience;
ALTER TABLE public.push_campaigns ADD CONSTRAINT push_campaigns_store_audience CHECK (store_id IS NOT NULL OR audience IN ('all','lojistas','motoristas_sem_pix','people'));

CREATE OR REPLACE FUNCTION public._campaign_audience(p_audience text, p_store uuid, p_ids uuid[])
RETURNS SETOF uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    WITH base AS (
        SELECT x.id FROM (
            SELECT p.id FROM public.profiles p WHERE p_audience = 'all'
            UNION ALL
            SELECT st.owner_id FROM public.stores st WHERE p_audience = 'lojistas' AND st.is_active AND st.owner_id IS NOT NULL
            UNION ALL
            SELECT v.driver_id FROM public.driver_vehicles v WHERE p_audience = 'motoristas_sem_pix'
               AND NOT EXISTS (SELECT 1 FROM public.driver_payout_keys k WHERE k.driver_id = v.driver_id)
            UNION ALL
            SELECT u FROM unnest(p_ids) u WHERE p_audience = 'people'
            UNION ALL
            SELECT f.follower_id FROM public.follows f JOIN public.stores st ON st.owner_id = f.following_id
             WHERE p_audience = 'store_followers' AND st.id = p_store
            UNION ALL
            SELECT o.buyer_id FROM public.orders o
             WHERE p_audience = 'store_customers' AND o.store_id = p_store AND o.buyer_id IS NOT NULL AND o.status <> 'rejected'
        ) x(id)
    ),
    devices AS (
        SELECT user_id AS id FROM public.push_subscriptions
        UNION
        SELECT user_id FROM public.native_push_tokens WHERE platform = 'android'
    )
    SELECT DISTINCT b.id FROM base b
      JOIN devices d ON d.id = b.id
      JOIN public.profiles p ON p.id = b.id AND p.is_blocked IS NOT TRUE
      WHERE b.id IS NOT NULL
        AND (p_store IS NULL OR EXISTS (SELECT 1 FROM public.update_notification_prefs x WHERE x.profile_id = b.id AND x.promo_enabled))
$function$;
REVOKE ALL ON FUNCTION public._campaign_audience(text, uuid, uuid[]) FROM PUBLIC, anon, authenticated;
