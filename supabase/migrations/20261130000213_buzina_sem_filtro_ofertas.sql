-- iUser — Buzina (avisos push em massa): sem o filtro de "Ofertas e promoções" (decisão de 02/12/2026).
-- O aviso do ADMINISTRADOR vai para todo aparelho com push cadastrado e conta não bloqueada, como as corridas e as mensagens.
-- A buzina das LOJAS (campanha com store_id) continua exigindo "Ofertas e promoções": é publicidade de loja.
-- Rollback: supabase/rollbacks/buzina_sem_filtro_ofertas_rollback.sql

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

CREATE OR REPLACE FUNCTION public.campaign_claim(p_campaign uuid, p_limit integer)
RETURNS SETOF uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
    IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Só o serviço.' USING ERRCODE = '42501'; END IF;
    RETURN QUERY
    WITH next AS (
        SELECT q.profile_id FROM public.push_campaign_queue q
         WHERE q.campaign_id = p_campaign AND q.sent_at IS NULL
           AND (EXISTS (SELECT 1 FROM public.push_campaigns c WHERE c.id = p_campaign AND c.store_id IS NULL)
                OR EXISTS (SELECT 1 FROM public.update_notification_prefs x WHERE x.profile_id = q.profile_id AND x.promo_enabled))
         ORDER BY q.profile_id
         LIMIT greatest(1, least(coalesce(p_limit, 100), 500))
         FOR UPDATE SKIP LOCKED
    )
    UPDATE public.push_campaign_queue q SET sent_at = now()
      FROM next WHERE q.campaign_id = p_campaign AND q.profile_id = next.profile_id
    RETURNING q.profile_id;
END
$function$;
