-- 20261230000254_driver_pix_required.sql
-- O Pix para receber passa a ser OBRIGATÓRIO para o motorista: sem ele não fica online e não é oferecido a quem pede corrida.
-- Assim o passageiro nunca chega a "o motorista ainda não cadastrou o Pix". Depende da ...252.
-- Quem já está online sem Pix continua com o modo ligado, mas sai da lista de carros até cadastrar (o app mostra o que falta).
-- Rollback: supabase/rollbacks/driver_pix_required_rollback.sql

CREATE OR REPLACE FUNCTION public.driver_pricing_require_pix() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NEW.driver_mode_active AND (TG_OP = 'INSERT' OR NOT COALESCE(OLD.driver_mode_active, false))
       AND COALESCE(auth.role(), '') = 'authenticated'
       AND NOT EXISTS (SELECT 1 FROM public.driver_payout_keys k WHERE k.driver_id = NEW.driver_id) THEN
        RAISE EXCEPTION 'Cadastre a sua chave Pix antes de ficar online: é por ela que você recebe.' USING ERRCODE = '42501', HINT = 'driver_pix_required';
    END IF;
    RETURN NEW;
END; $function$;
DROP TRIGGER IF EXISTS driver_pricing_pix ON public.driver_pricing;
CREATE TRIGGER driver_pricing_pix BEFORE INSERT OR UPDATE OF driver_mode_active ON public.driver_pricing FOR EACH ROW EXECUTE FUNCTION public.driver_pricing_require_pix();
REVOKE ALL ON FUNCTION public.driver_pricing_require_pix() FROM PUBLIC, anon, authenticated;

-- a mesma regra decide a lista de carros, a chamada e o aceite; a única linha nova é a do Pix
CREATE OR REPLACE FUNCTION public._direct_driver_block(p_driver uuid, p_ride uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_driver AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)) THEN RETURN 'blocked'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_pricing dp WHERE dp.driver_id = p_driver AND dp.driver_mode_active AND dp.live_location_sync
                   AND dp.live_lat IS NOT NULL AND dp.live_updated_at > now() - interval '10 minutes') THEN RETURN 'offline'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.driver_payout_keys k WHERE k.driver_id = p_driver) THEN RETURN 'no_pix'; END IF;
    IF NOT COALESCE((SELECT g.has_driver FROM public.get_active_plan_grants(p_driver) g), false) THEN RETURN 'no_plan'; END IF;
    IF public.get_driver_postpaid_debt(p_driver) >= public.get_postpaid_debt_limit() THEN RETURN 'debt'; END IF;
    IF EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.driver_id = p_driver AND r.status = 'accepted' AND r.id IS DISTINCT FROM p_ride) THEN RETURN 'busy'; END IF;
    RETURN NULL;
END; $function$;
REVOKE ALL ON FUNCTION public._direct_driver_block(uuid, uuid) FROM PUBLIC, anon, authenticated;
