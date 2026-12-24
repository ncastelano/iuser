-- 20261230000205_flash_push.sql
-- Push para todo mundo quando sai um flash novo. Cada flash vira um aviso (profile_notifications, kind 'flash_new')
-- para cada pessoa ativa, e o push sai pelo caminho de sempre (LIVE_PUSH_KINDS / trg_ping_live_push).
-- Regras (decisão do dono, com a proposta de limite):
--   1) no máximo 1 aviso de flash por autor a cada hora (flash_push_log): quem posta muito não lota o celular de todos;
--   2) quem não quer receber desliga em "Avisar quando sair um flash" (flash_push_optout; só a própria pessoa mexe);
--   3) o autor não recebe o próprio aviso e contas inativas, bloqueadas ou ocultadas não recebem.
-- Rollback: supabase/rollbacks/flash_push_rollback.sql

-- a) tipo novo no aviso (a CHECK de profile_notifications.kind é recriada com os tipos que já existiam + flash_new)
DO $$
DECLARE c record;
BEGIN
    FOR c IN SELECT conname FROM pg_constraint
             WHERE conrelid = 'public.profile_notifications'::regclass AND contype = 'c'
               AND pg_get_constraintdef(oid) LIKE '%kind%'
    LOOP
        EXECUTE format('ALTER TABLE public.profile_notifications DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;

ALTER TABLE public.profile_notifications ADD CONSTRAINT profile_notifications_kind_check CHECK (kind = ANY (ARRAY[
    'story_booking_ask','appointment_cancelled','appointment_changed','appointment_confirmed','appointment_new',
    'comment_like','comment_reply','customer_review','delivery_at_door','delivery_cancelled','delivery_completed',
    'delivery_done','delivery_driver_accepted','delivery_driver_arrived','delivery_driver_assigned',
    'delivery_driver_cancelled','delivery_driver_idle','delivery_driver_waiting','delivery_issue','delivery_late',
    'delivery_message','delivery_order_preparing','delivery_order_ready','delivery_picked_up','delivery_quit_blocked',
    'digital_access_released','digital_order_new','dispute_update','dues_update','favorite_accepted','favorite_declined',
    'favorite_invite','follow','group_invite','invite_signup','link_visit','moderation_update','order_accepted',
    'order_customer_cancelled','order_customer_update','order_delivered','order_new','order_no_driver','order_payment',
    'order_ready','order_rejected','order_store_timeout','order_waiting_store','product_like','profile_comment',
    'profile_view','publication_comment','publication_like','ride_application','ride_offer_agreed','ride_offer_declined',
    'ride_offer_expired','ride_offer_new','ride_review','ride_selected','ride_wait_declined','ride_wait_ended',
    'ride_wait_requested','ride_wait_started','service_application','service_completed','service_like','service_review',
    'service_selected','status_notice','store_cart_add','store_client_approved','store_client_request','store_product_view',
    'store_reject_warning','store_visit','story_like','story_comment','flash_new'
]));

-- b) o gatilho que acorda o envio do push também olha o aviso novo
CREATE OR REPLACE FUNCTION public.trg_ping_live_push() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.kind = ANY (ARRAY[
        'delivery_driver_assigned', 'delivery_picked_up', 'delivery_at_door', 'delivery_message', 'delivery_issue',
        'delivery_driver_accepted', 'delivery_driver_arrived', 'delivery_driver_cancelled', 'delivery_cancelled',
        'delivery_order_ready', 'delivery_completed', 'favorite_invite', 'favorite_accepted', 'favorite_declined',
        'dues_update', 'dispute_update', 'moderation_update', 'ride_offer_new', 'ride_offer_declined',
        'ride_offer_agreed', 'ride_offer_expired', 'ride_wait_requested', 'ride_wait_started', 'ride_wait_declined',
        'ride_wait_ended', 'order_waiting_store', 'order_store_timeout', 'order_customer_cancelled',
        'delivery_driver_idle', 'delivery_driver_waiting', 'delivery_late', 'delivery_quit_blocked',
        'store_reject_warning', 'order_no_driver', 'order_payment', 'store_client_request', 'store_client_approved',
        'store_visit', 'store_product_view', 'store_cart_add', 'flash_new'
    ]) THEN
        PERFORM public._ping_delivery_events();
    END IF;
    RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.trg_ping_live_push() FROM PUBLIC, anon, authenticated;

-- c) quem não quer receber os avisos de flash
CREATE TABLE IF NOT EXISTS public.flash_push_optout (
    profile_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.flash_push_optout ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flash_push_optout FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.flash_push_optout TO authenticated;
DROP POLICY IF EXISTS flash_push_optout_own ON public.flash_push_optout;
CREATE POLICY flash_push_optout_own ON public.flash_push_optout FOR ALL TO authenticated
    USING (profile_id = (SELECT auth.uid())) WITH CHECK (profile_id = (SELECT auth.uid()));

-- d) último aviso de flash de cada autor (limite de 1 por hora)
CREATE TABLE IF NOT EXISTS public.flash_push_log (
    author_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
    last_sent_at timestamptz NOT NULL
);
ALTER TABLE public.flash_push_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flash_push_log FROM PUBLIC, anon, authenticated;

-- e) o flash novo vira aviso para todas as pessoas ativas (menos o autor e quem desligou)
CREATE OR REPLACE FUNCTION public.trg_flash_push() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    autor record;
    texto text;
BEGIN
    IF NEW.author_id IS NULL THEN RETURN NEW; END IF;
    -- 1 aviso por autor a cada hora
    INSERT INTO public.flash_push_log (author_id, last_sent_at) VALUES (NEW.author_id, now())
    ON CONFLICT (author_id) DO UPDATE SET last_sent_at = now()
        WHERE public.flash_push_log.last_sent_at < now() - interval '1 hour';
    IF NOT FOUND THEN RETURN NEW; END IF;

    SELECT p.name, p."profileSlug" INTO autor FROM public.profiles p WHERE p.id = NEW.author_id;
    texto := coalesce(autor.name, 'Alguém') || ': ' || left(coalesce(NULLIF(btrim(NEW.content), ''), 'publicou um flash'), 80);

    INSERT INTO public.profile_notifications (profile_id, kind, actor_id, ref_id, meta, dedupe_key)
    SELECT p.id, 'flash_new', NEW.author_id, NEW.id,
           jsonb_build_object('title', 'Novo flash no iUser', 'text', texto, 'path', '/flash?de=' || NEW.id::text),
           'flash:' || NEW.id::text
    FROM public.profiles p
    WHERE p.id <> NEW.author_id
      AND coalesce(p.is_active, true) AND coalesce(p.is_blocked, false) = false
      AND NOT EXISTS (SELECT 1 FROM public.flash_push_optout o WHERE o.profile_id = p.id)
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.trg_flash_push() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS flashes_push_new ON public.flashes;
CREATE TRIGGER flashes_push_new AFTER INSERT ON public.flashes FOR EACH ROW EXECUTE FUNCTION public.trg_flash_push();
