-- 20261130000222_account_pause_traces.sql
-- PAUSA DE CONTA, parte 2: NENHUM RASTRO (decisão do dono, 04/12/2026). Com a conta pausada, além do perfil, lojas, produtos e
-- flashes (migration 20261130000220), somem também: comentários, curtidas, avaliações (compra, serviço, corrida, agendamento e
-- aluguel), seguidores, mensagens de comunidade, visitas, localização ao vivo, presença, veículo, imóveis, serviços do perfil
-- e conteúdo digital. Quem pausou continua vendo o próprio conteúdo (auth.uid() = dono da linha).
-- Como: políticas RESTRICTIVE de SELECT (somadas às permissivas) que conferem o perfil de cada coluna que aponta para uma pessoa.
-- Além disso, as funções públicas que devolviam dados de outras pessoas ganharam o filtro de conta ativa (o corpo é o que já
-- está no banco; só se acrescentou a condição — ver supabase/rollbacks/account_pause_traces_rollback.sql para a versão anterior).
-- Rollback: supabase/rollbacks/account_pause_traces_rollback.sql

-- ---- políticas de rastro ----
DROP POLICY IF EXISTS comments_account_live_traces ON public.comments;
CREATE POLICY comments_account_live_traces ON public.comments AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS comment_likes_account_live_traces ON public.comment_likes;
CREATE POLICY comment_likes_account_live_traces ON public.comment_likes AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS flash_comments_account_live_traces ON public.flash_comments;
CREATE POLICY flash_comments_account_live_traces ON public.flash_comments AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((author_id IS NULL OR auth.uid() = author_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = author_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS flash_likes_account_live_traces ON public.flash_likes;
CREATE POLICY flash_likes_account_live_traces ON public.flash_likes AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS likes_account_live_traces ON public.likes;
CREATE POLICY likes_account_live_traces ON public.likes AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS mural_posts_account_live_traces ON public.mural_posts;
CREATE POLICY mural_posts_account_live_traces ON public.mural_posts AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS mural_comments_account_live_traces ON public.mural_comments;
CREATE POLICY mural_comments_account_live_traces ON public.mural_comments AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS mural_likes_account_live_traces ON public.mural_likes;
CREATE POLICY mural_likes_account_live_traces ON public.mural_likes AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS product_reviews_account_live_traces ON public.product_reviews;
CREATE POLICY product_reviews_account_live_traces ON public.product_reviews AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS product_review_likes_account_live_traces ON public.product_review_likes;
CREATE POLICY product_review_likes_account_live_traces ON public.product_review_likes AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS product_ratings_account_live_traces ON public.product_ratings;
CREATE POLICY product_ratings_account_live_traces ON public.product_ratings AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS customer_reviews_account_live_traces ON public.customer_reviews;
CREATE POLICY customer_reviews_account_live_traces ON public.customer_reviews AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((reviewer_id IS NULL OR auth.uid() = reviewer_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = reviewer_id AND p.is_active IS NOT FALSE)) AND (reviewee_id IS NULL OR auth.uid() = reviewee_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = reviewee_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS service_reviews_account_live_traces ON public.service_reviews;
CREATE POLICY service_reviews_account_live_traces ON public.service_reviews AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((reviewer_id IS NULL OR auth.uid() = reviewer_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = reviewer_id AND p.is_active IS NOT FALSE)) AND (reviewee_id IS NULL OR auth.uid() = reviewee_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = reviewee_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS ride_reviews_account_live_traces ON public.ride_reviews;
CREATE POLICY ride_reviews_account_live_traces ON public.ride_reviews AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((reviewer_id IS NULL OR auth.uid() = reviewer_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = reviewer_id AND p.is_active IS NOT FALSE)) AND (reviewee_id IS NULL OR auth.uid() = reviewee_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = reviewee_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS appointment_reviews_account_live_traces ON public.appointment_reviews;
CREATE POLICY appointment_reviews_account_live_traces ON public.appointment_reviews AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((reviewer_id IS NULL OR auth.uid() = reviewer_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = reviewer_id AND p.is_active IS NOT FALSE)) AND (reviewee_id IS NULL OR auth.uid() = reviewee_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = reviewee_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS follows_account_live_traces ON public.follows;
CREATE POLICY follows_account_live_traces ON public.follows AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((follower_id IS NULL OR auth.uid() = follower_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = follower_id AND p.is_active IS NOT FALSE)) AND (following_id IS NULL OR auth.uid() = following_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = following_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS community_messages_account_live_traces ON public.community_messages;
CREATE POLICY community_messages_account_live_traces ON public.community_messages AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)) AND (ref_profile_id IS NULL OR auth.uid() = ref_profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = ref_profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS community_members_account_live_traces ON public.community_members;
CREATE POLICY community_members_account_live_traces ON public.community_members AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS communities_account_live_traces ON public.communities;
CREATE POLICY communities_account_live_traces ON public.communities AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((creator_id IS NULL OR auth.uid() = creator_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = creator_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS profile_views_account_live_traces ON public.profile_views;
CREATE POLICY profile_views_account_live_traces ON public.profile_views AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)) AND (visitor_id IS NULL OR auth.uid() = visitor_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = visitor_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS profile_visits_account_live_traces ON public.profile_visits;
CREATE POLICY profile_visits_account_live_traces ON public.profile_visits AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)) AND (viewer_id IS NULL OR auth.uid() = viewer_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = viewer_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS store_views_account_live_traces ON public.store_views;
CREATE POLICY store_views_account_live_traces ON public.store_views AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((viewer_id IS NULL OR auth.uid() = viewer_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = viewer_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS store_visits_account_live_traces ON public.store_visits;
CREATE POLICY store_visits_account_live_traces ON public.store_visits AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((viewer_id IS NULL OR auth.uid() = viewer_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = viewer_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS product_views_account_live_traces ON public.product_views;
CREATE POLICY product_views_account_live_traces ON public.product_views AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((viewer_id IS NULL OR auth.uid() = viewer_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = viewer_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS profile_live_location_account_live_traces ON public.profile_live_location;
CREATE POLICY profile_live_location_account_live_traces ON public.profile_live_location AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS profile_presence_account_live_traces ON public.profile_presence;
CREATE POLICY profile_presence_account_live_traces ON public.profile_presence AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS driver_vehicles_account_live_traces ON public.driver_vehicles;
CREATE POLICY driver_vehicles_account_live_traces ON public.driver_vehicles AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((driver_id IS NULL OR auth.uid() = driver_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = driver_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS rental_listings_account_live_traces ON public.rental_listings;
CREATE POLICY rental_listings_account_live_traces ON public.rental_listings AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((owner_id IS NULL OR auth.uid() = owner_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = owner_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS provider_services_account_live_traces ON public.provider_services;
CREATE POLICY provider_services_account_live_traces ON public.provider_services AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((profile_id IS NULL OR auth.uid() = profile_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = profile_id AND p.is_active IS NOT FALSE)));

DROP POLICY IF EXISTS digital_contents_account_live_traces ON public.digital_contents;
CREATE POLICY digital_contents_account_live_traces ON public.digital_contents AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING ((owner_id IS NULL OR auth.uid() = owner_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = owner_id AND p.is_active IS NOT FALSE)));

-- ---- funções públicas: filtro de conta ativa ----
-- get_live_location_for: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_live_location_for(p_ids uuid[])
 RETURNS TABLE(profile_id uuid, lat double precision, lng double precision, updated_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT l.profile_id, round(l.lat::numeric, 3)::double precision, round(l.lng::numeric, 3)::double precision, l.updated_at
    FROM public.profile_live_location l
    JOIN public.profiles p ON p.id = l.profile_id AND p.is_active IS NOT FALSE
    WHERE l.profile_id = ANY (p_ids[1:100])
      AND p.live_location AND COALESCE(p.show_location, true)
      AND l.updated_at > now() - interval '6 hours';
$function$;

-- get_profile_city: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_profile_city(p_slug text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT (SELECT m[1] || ' - ' || m[2] FROM regexp_match(p.address, ',\s*([^,]+?)\s-\s([^,]+?)(?:,|$)') m)
    FROM public.profiles p
    WHERE p."profileSlug" = p_slug AND p.show_location IS NOT FALSE AND p.is_active IS NOT FALSE
    LIMIT 1
$function$;

-- get_profiles_ranking_info: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_profiles_ranking_info(p_ids uuid[])
 RETURNS TABLE(id uuid, points integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT p.id, (CASE WHEN st.use_total_score THEN COALESCE(ps.total, 0) ELSE COALESCE(pp.total, 0) END)::integer
    FROM public.profiles p
    CROSS JOIN public.points_settings st
    LEFT JOIN public.profile_points pp ON pp.profile_id = p.id
    LEFT JOIN public.profile_scores ps ON ps.profile_id = p.id
    WHERE p.id = ANY (p_ids[1:200]) AND p.is_active IS NOT FALSE;
$function$;

-- get_levels_for: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_levels_for(p_ids uuid[])
 RETURNS TABLE(user_id uuid, level_id uuid, level_name text, level_order integer, border_style text, border_color text, border_colors text[], background_style text, badge_style text, icon text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT p.id, l.id, l.name, l.level_order, l.border_style, l.border_color, l.border_colors, l.background_style, l.badge_style, l.icon
      FROM public.profiles p JOIN public.network_levels l ON l.id = public._effective_level_id(p.id)
     WHERE p.id = ANY (p_ids[1:200]) AND p.is_active IS NOT FALSE;
$function$;

-- get_rental_reviews: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_rental_reviews(p_listing uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT COALESCE(jsonb_agg(t ORDER BY t.created_at DESC), '[]'::jsonb) FROM (
        SELECT r.rating, r.comment, r.created_at, pr.name AS reviewer_name, pr."profileSlug" AS reviewer_slug
        FROM public.appointment_reviews r
        JOIN public.appointments a ON a.id = r.appointment_id
        JOIN public.profiles pr ON pr.id = r.reviewer_id AND pr.is_active IS NOT FALSE
        WHERE r.kind = 'service' AND a.rental_listing_id = p_listing
        ORDER BY r.created_at DESC LIMIT 30) t;
$function$;

-- get_profile_achievements: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_profile_achievements(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'equipped', (SELECT te.code FROM public.profile_title_equipped te JOIN public.profiles p ON p.id = te.profile_id
                      WHERE p."profileSlug" = p_slug AND p.is_active IS NOT FALSE LIMIT 1),
        'items', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', a.code, 'kind', a.kind, 'name', a.name, 'icon', a.icon, 'color', a.color, 'physical', a.physical)
                                            ORDER BY a.sort_order)
                             FROM public.profile_achievements pa
                             JOIN public.profiles p ON p.id = pa.profile_id AND p."profileSlug" = p_slug AND p.is_active IS NOT FALSE
                             JOIN public.achievements a ON a.code = pa.code AND a.is_active), '[]'::jsonb))
$function$;

-- get_driver_recent_rides: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_driver_recent_rides(p_driver uuid, p_limit integer DEFAULT 6)
 RETURNS TABLE(ride_id uuid, rode_at timestamp with time zone, distance_km numeric, origin_address text, destination_address text, rating integer, comment text, reviewer_name text, reviewer_slug text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT r.id,
           COALESCE(r.ride_started_at, r.created_at),
           r.distance_km,
           COALESCE(public._coarse_address(r.origin_address), 'um local'),
           COALESCE(public._coarse_address(r.destination_address), 'um local'),
           rv.rating,
           NULLIF(btrim(rv.comment), ''),
           p.name,
           p."profileSlug"
    FROM public.ride_requests r
    LEFT JOIN public.ride_reviews rv ON rv.ride_request_id = r.id AND rv.reviewee_id = p_driver AND EXISTS (SELECT 1 FROM public.profiles x WHERE x.id = rv.reviewer_id AND x.is_active IS NOT FALSE)
    LEFT JOIN public.profiles p ON p.id = rv.reviewer_id
    WHERE r.driver_id = p_driver AND r.status = 'completed' AND EXISTS (SELECT 1 FROM public.profiles d WHERE d.id = p_driver AND d.is_active IS NOT FALSE)
    ORDER BY COALESCE(r.ride_started_at, r.created_at) DESC
    LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 6), 20))
$function$;

-- get_active_drivers_map: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_active_drivers_map(p_lat double precision, p_lng double precision, p_radius_km double precision DEFAULT 30)
 RETURNS TABLE(kind text, lat double precision, lng double precision, age_seconds integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_r double precision;
    c_step constant double precision := 0.003;      -- grade de ~330 m
    c_fresh constant interval := interval '10 minutes';
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'login_required' USING ERRCODE = '28000';
    END IF;
    IF p_lat IS NULL OR p_lng IS NULL OR p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN
        RAISE EXCEPTION 'invalid_position' USING ERRCODE = '22023';
    END IF;
    v_r := LEAST(GREATEST(COALESCE(p_radius_km, 30), 1), 50);

    RETURN QUERY
    SELECT d.kind, d.glat, d.glng, d.age
    FROM (
        SELECT
            v.vehicle_kind AS kind,
            round(dp.live_lat / c_step) * c_step AS glat,
            round(dp.live_lng / c_step) * c_step AS glng,
            EXTRACT(EPOCH FROM (now() - dp.live_updated_at))::integer AS age,
            -- distância (km) até o ponto pedido, pela posição real (só para filtrar/ordenar; não sai da função)
            6371 * 2 * asin(sqrt(
                power(sin(radians(dp.live_lat - p_lat) / 2), 2)
                + cos(radians(p_lat)) * cos(radians(dp.live_lat)) * power(sin(radians(dp.live_lng - p_lng) / 2), 2)
            )) AS dist_km
        FROM public.driver_pricing dp
        JOIN public.profiles pr ON pr.id = dp.driver_id AND pr.is_active IS NOT FALSE
        JOIN LATERAL (
            SELECT dv.vehicle_kind
            FROM public.driver_vehicles dv
            WHERE dv.driver_id = dp.driver_id
            ORDER BY dv.updated_at DESC NULLS LAST
            LIMIT 1
        ) v ON true
        WHERE dp.driver_mode_active
          AND dp.live_location_sync
          AND dp.live_lat IS NOT NULL AND dp.live_lng IS NOT NULL
          AND dp.live_updated_at > now() - c_fresh
          AND dp.driver_id <> v_uid
          AND COALESCE(pr.is_blocked, false) = false
    ) d
    WHERE d.dist_km <= v_r
    ORDER BY d.dist_km
    LIMIT 100;
END;
$function$;

-- get_radar_drivers: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_radar_drivers(p_lat double precision, p_lng double precision, p_radius_km double precision DEFAULT 30)
 RETURNS TABLE(driver_id uuid, vehicle_slug text, vehicle_kind text, car_model text, car_color text, car_photo_url text, passenger_capacity integer, has_baby_seat boolean, services text[], trunk_bags_pequena integer, trunk_bags_media integer, trunk_bags_grande integer, trunk_suitcases_pequena integer, trunk_suitcases_media integer, trunk_suitcases_grande integer, name text, profile_slug text, avatar_url text, rides_completed bigint, rating_avg numeric, rating_count bigint, member_since timestamp with time zone, pricing_mode text, base_distance_km numeric, base_fee numeric, price_per_km_after_base numeric, lat double precision, lng double precision, age_seconds integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_r double precision;
    c_step constant double precision := 0.003;      -- grade de ~330 m
    c_fresh constant interval := interval '10 minutes';
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'login_required' USING ERRCODE = '28000';
    END IF;
    IF p_lat IS NULL OR p_lng IS NULL OR p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN
        RAISE EXCEPTION 'invalid_position' USING ERRCODE = '22023';
    END IF;
    v_r := LEAST(GREATEST(COALESCE(p_radius_km, 30), 1), 50);

    RETURN QUERY
    SELECT d.driver_id, d.vehicle_slug, d.vehicle_kind, d.car_model, d.car_color, d.car_photo_url,
           d.passenger_capacity, d.has_baby_seat, d.services,
           d.trunk_bags_pequena, d.trunk_bags_media, d.trunk_bags_grande,
           d.trunk_suitcases_pequena, d.trunk_suitcases_media, d.trunk_suitcases_grande,
           d.name, d.profile_slug, d.avatar_url,
           d.rides_completed, d.rating_avg, d.rating_count, d.member_since,
           d.pricing_mode, d.base_distance_km, d.base_fee, d.price_per_km_after_base,
           d.glat, d.glng, d.age
    FROM (
        SELECT
            dp.driver_id AS driver_id,
            v.vehicle_slug AS vehicle_slug, v.vehicle_kind AS vehicle_kind, v.car_model AS car_model, v.car_color AS car_color,
            v.car_photo_url AS car_photo_url, v.passenger_capacity AS passenger_capacity, v.has_baby_seat AS has_baby_seat, v.services AS services,
            v.trunk_bags_pequena AS trunk_bags_pequena, v.trunk_bags_media AS trunk_bags_media, v.trunk_bags_grande AS trunk_bags_grande,
            v.trunk_suitcases_pequena AS trunk_suitcases_pequena, v.trunk_suitcases_media AS trunk_suitcases_media, v.trunk_suitcases_grande AS trunk_suitcases_grande,
            pr.name AS name, pr."profileSlug" AS profile_slug, pr.avatar_url AS avatar_url,
            st.rides_completed AS rides_completed, st.rating_avg AS rating_avg, st.rating_count AS rating_count, st.member_since AS member_since,
            dp.pricing_mode AS pricing_mode, dp.base_distance_km AS base_distance_km, dp.base_fee AS base_fee, dp.price_per_km_after_base AS price_per_km_after_base,
            round(dp.live_lat / c_step) * c_step AS glat,
            round(dp.live_lng / c_step) * c_step AS glng,
            EXTRACT(EPOCH FROM (now() - dp.live_updated_at))::integer AS age,
            -- distância (km) até o ponto pedido, pela posição real (só para filtrar/ordenar; não sai da função)
            6371 * 2 * asin(sqrt(
                power(sin(radians(dp.live_lat - p_lat) / 2), 2)
                + cos(radians(p_lat)) * cos(radians(dp.live_lat)) * power(sin(radians(dp.live_lng - p_lng) / 2), 2)
            )) AS dist_km
        FROM public.driver_pricing dp
        JOIN public.profiles pr ON pr.id = dp.driver_id AND pr.is_active IS NOT FALSE
        JOIN LATERAL (
            SELECT dv.vehicle_slug, dv.vehicle_kind, dv.car_model, dv.car_color, dv.car_photo_url, dv.passenger_capacity, dv.has_baby_seat, dv.services,
                   dv.trunk_bags_pequena, dv.trunk_bags_media, dv.trunk_bags_grande,
                   dv.trunk_suitcases_pequena, dv.trunk_suitcases_media, dv.trunk_suitcases_grande
            FROM public.driver_vehicles dv
            WHERE dv.driver_id = dp.driver_id AND dv.vehicle_slug IS NOT NULL
            ORDER BY dv.updated_at DESC NULLS LAST
            LIMIT 1
        ) v ON true
        LEFT JOIN LATERAL (SELECT * FROM public.get_driver_public_stats(dp.driver_id)) st ON true
        WHERE dp.driver_mode_active
          AND dp.live_location_sync
          AND dp.live_lat IS NOT NULL AND dp.live_lng IS NOT NULL
          AND dp.live_updated_at > now() - c_fresh
          AND dp.driver_id <> v_uid
          AND COALESCE(pr.is_blocked, false) = false
    ) d
    WHERE d.dist_km <= v_r
    ORDER BY d.dist_km
    LIMIT 100;
END;
$function$;

-- get_photo_campaign: só acrescenta o filtro de conta ativa (o resto da definição é o que já está no banco)
CREATE OR REPLACE FUNCTION public.get_photo_campaign(p_community uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_user uuid := auth.uid(); c public.communities; v_today date; v_member boolean; v_voted uuid; v_has boolean; v_list jsonb;
BEGIN
    SELECT * INTO c FROM public.communities WHERE id = p_community;
    IF NOT FOUND THEN RETURN NULL; END IF;
    PERFORM public._community_close_rounds(p_community);
    SELECT * INTO c FROM public.communities WHERE id = p_community;
    v_today := public._community_today(p_community);
    v_member := public._community_is_member(p_community, v_user);
    SELECT candidate_id INTO v_voted FROM public.community_photo_votes
    WHERE community_id = p_community AND round_day = v_today AND voter_id = v_user;
    v_has := v_voted IS NOT NULL;

    SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.rank_votes DESC, t.created_at ASC), '[]'::jsonb) INTO v_list
    FROM (
        SELECT cand.id, cand.image_url, cand.created_at,
               (cand.proposer_id = v_user) AS is_mine,
               (cand.id = v_voted) AS my_vote,
               pr."profileSlug" AS proposer_slug,
               (SELECT count(*) FROM public.community_photo_votes v WHERE v.candidate_id = cand.id) AS rank_votes,
               CASE WHEN v_has THEN (SELECT count(*) FROM public.community_photo_votes v WHERE v.candidate_id = cand.id) ELSE NULL END AS votes
        FROM public.community_photo_candidates cand
        JOIN public.profiles pr ON pr.id = cand.proposer_id AND pr.is_active IS NOT FALSE
        WHERE cand.community_id = p_community AND cand.round_day = v_today AND cand.outcome IS NULL
    ) t;

    -- rank_votes só ordenava: não sai no resultado
    RETURN jsonb_build_object(
        'current_image', c.image_url,
        'kind', c.kind,
        'is_member', v_member,
        'has_voted', v_has,
        'candidates', (SELECT COALESCE(jsonb_agg(e - 'rank_votes'), '[]'::jsonb) FROM jsonb_array_elements(v_list) e)
    );
END; $function$;
