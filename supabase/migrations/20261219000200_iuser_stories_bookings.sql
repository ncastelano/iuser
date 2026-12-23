-- Histórias do iUser — passo 2: agendamentos (regras 9 e 10 de docs/decisions/0010-historias-do-iuser-no-flash.md).
-- Depende de 20261219000100_iuser_stories.sql.
-- 9. agendamento numa loja: vira história só se a loja deixar agendamentos públicos (stores.story_bookings_public).
-- 10. agendamento com uma pessoa: a pessoa é avisada e escolhe (profiles.story_bookings_mode):
--     'ask' (padrão: pergunta), 'show' (mostra sem perguntar), 'hide' (nunca mostra).
-- Cancelar um agendamento tira a história. Nunca cancela o agendamento por causa da história.

-- configurações (colunas PRIVADAS: não entram nas listas públicas)
ALTER TABLE public.stores ADD COLUMN IF NOT EXISTS story_bookings_public boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS story_bookings_mode text NOT NULL DEFAULT 'ask';
DO $$ BEGIN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_story_bookings_mode_check
        CHECK (story_bookings_mode IN ('ask', 'show', 'hide'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- tipos novos de história
ALTER TABLE public.iuser_stories DROP CONSTRAINT IF EXISTS iuser_stories_kind_check;
ALTER TABLE public.iuser_stories ADD CONSTRAINT iuser_stories_kind_check CHECK (kind IN (
    'pessoa_entrou', 'loja_abriu', 'produto_publicado', 'servico_publicado',
    'publicacao_feita', 'veiculo_cadastrado', 'venda_loja', 'servico_feito',
    'agendamento_loja', 'agendamento_pessoa'));

-- pergunta ao prestador (uma por agendamento com pessoa)
CREATE TABLE IF NOT EXISTS public.story_booking_asks (
    appointment_id uuid PRIMARY KEY REFERENCES public.appointments(id) ON DELETE CASCADE,
    provider_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    decision text CHECK (decision IN ('show', 'remove')),
    decided_at timestamptz
);
ALTER TABLE public.story_booking_asks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.story_booking_asks FROM PUBLIC, anon, authenticated;

-- aviso novo para a pergunta: entra na lista de tipos aceitos da notificação do perfil
DO $$
DECLARE
    v_name text;
    v_def text;
BEGIN
    SELECT c.conname, pg_get_constraintdef(c.oid) INTO v_name, v_def
      FROM pg_constraint c
     WHERE c.conrelid = 'public.profile_notifications'::regclass AND c.contype = 'c'
       AND pg_get_constraintdef(c.oid) LIKE '%appointment_new%'
     LIMIT 1;
    IF v_name IS NULL THEN
        RAISE EXCEPTION 'não achei a restrição de tipos de profile_notifications';
    END IF;
    IF v_def NOT LIKE '%story_booking_ask%' THEN
        EXECUTE format('ALTER TABLE public.profile_notifications DROP CONSTRAINT %I', v_name);
        EXECUTE format('ALTER TABLE public.profile_notifications ADD CONSTRAINT %I CHECK (%s)', v_name,
            replace(substring(v_def FROM 'CHECK \((.*)\)$'), 'kind = ANY (ARRAY[', 'kind = ANY (ARRAY[''story_booking_ask''::text, '));
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- Gatilho: agendamento criado
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._story_booking_created() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_customer text;
    v_store_name text;
    v_provider uuid;
    v_provider_name text;
    v_mode text;
    v_text text;
BEGIN
    IF NEW.status = 'cancelled' OR NEW.customer_id IS NULL THEN RETURN NEW; END IF;
    SELECT p.name INTO v_customer FROM public.profiles p WHERE p.id = NEW.customer_id;
    v_customer := COALESCE(v_customer, 'Alguém');

    IF NEW.store_id IS NOT NULL THEN
        -- item 9: loja com agendamentos públicos
        IF NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = NEW.store_id AND s.story_bookings_public) THEN
            RETURN NEW;
        END IF;
        SELECT s.name INTO v_store_name FROM public.stores s WHERE s.id = NEW.store_id;
        v_text := v_customer || ' agendou ' || COALESCE(NEW.service_name, 'um serviço') || ' em ' || COALESCE(v_store_name, 'uma loja');
        PERFORM public._story_publish('agendamento_loja', NEW.customer_id, NEW.store_id, NEW.id, v_text);
        RETURN NEW;
    END IF;

    -- item 10: agendamento com uma pessoa
    v_provider := COALESCE(NEW.provider_profile_id, NEW.owner_id);
    IF v_provider IS NULL OR v_provider = NEW.customer_id THEN RETURN NEW; END IF;
    SELECT p.name, p.story_bookings_mode INTO v_provider_name, v_mode FROM public.profiles p WHERE p.id = v_provider;
    v_provider_name := COALESCE(v_provider_name, 'alguém');
    v_text := v_customer || ' agendou ' || COALESCE(NEW.service_name, 'um serviço') || ' com ' || v_provider_name;

    IF v_mode = 'show' THEN
        PERFORM public._story_publish('agendamento_pessoa', NEW.customer_id, NULL, NEW.id, v_text);
    ELSIF v_mode = 'ask' THEN
        INSERT INTO public.story_booking_asks (appointment_id, provider_id, actor_id)
        VALUES (NEW.id, v_provider, NEW.customer_id)
        ON CONFLICT (appointment_id) DO NOTHING;
        INSERT INTO public.profile_notifications (profile_id, kind, actor_id, ref_id, meta)
        VALUES (v_provider, 'story_booking_ask', NEW.customer_id, NEW.id,
                jsonb_build_object('title', 'Agendamento para mostrar?',
                                   'text', v_text || '. Quer que isso apareça no Flash?',
                                   'path', '/flash?historias=perguntas'));
    END IF;
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- uma falha na história nunca pode derrubar a venda, o pedido, o agendamento ou o cadastro
    RAISE WARNING 'historias (%): % %', TG_NAME, SQLSTATE, SQLERRM;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._story_booking_created() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS iuser_story_booking_created ON public.appointments;
CREATE TRIGGER iuser_story_booking_created AFTER INSERT ON public.appointments
    FOR EACH ROW EXECUTE FUNCTION public._story_booking_created();

-- cancelado: a história sai e a pergunta fica fechada (o agendamento NÃO é mexido aqui)
CREATE OR REPLACE FUNCTION public._story_booking_cancelled() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.status = 'cancelled' AND OLD.status IS DISTINCT FROM 'cancelled' THEN
        DELETE FROM public.iuser_stories WHERE ref_id = NEW.id AND kind IN ('agendamento_loja', 'agendamento_pessoa');
        UPDATE public.story_booking_asks SET decided_at = now() WHERE appointment_id = NEW.id AND decided_at IS NULL;
    END IF;
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- uma falha na história nunca pode derrubar a venda, o pedido, o agendamento ou o cadastro
    RAISE WARNING 'historias (%): % %', TG_NAME, SQLSTATE, SQLERRM;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._story_booking_cancelled() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS iuser_story_booking_cancelled ON public.appointments;
CREATE TRIGGER iuser_story_booking_cancelled AFTER UPDATE OF status ON public.appointments
    FOR EACH ROW EXECUTE FUNCTION public._story_booking_cancelled();

-- ---------------------------------------------------------------------------
-- Funções que o app chama
-- ---------------------------------------------------------------------------

-- a pessoa decide a pergunta: 'show' publica, 'remove' não publica, 'later' deixa pendente
CREATE OR REPLACE FUNCTION public.story_booking_decide(p_appointment uuid, p_decision text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ask public.story_booking_asks%ROWTYPE;
    v_appt public.appointments%ROWTYPE;
    v_name text;
BEGIN
    IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'login_required'); END IF;
    IF p_decision NOT IN ('show', 'remove', 'later') THEN RETURN jsonb_build_object('ok', false, 'error', 'bad_decision'); END IF;
    SELECT * INTO v_ask FROM public.story_booking_asks WHERE appointment_id = p_appointment;
    IF NOT FOUND OR v_ask.provider_id <> auth.uid() THEN RETURN jsonb_build_object('ok', false, 'error', 'not_provider'); END IF;
    IF v_ask.decided_at IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'already_decided'); END IF;
    IF p_decision = 'later' THEN RETURN jsonb_build_object('ok', true, 'decision', 'later'); END IF;

    IF p_decision = 'show' THEN
        SELECT * INTO v_appt FROM public.appointments WHERE id = p_appointment;
        IF FOUND AND v_appt.status <> 'cancelled' THEN
            SELECT p.name INTO v_name FROM public.profiles p WHERE p.id = v_ask.actor_id;
            PERFORM public._story_publish('agendamento_pessoa', v_ask.actor_id, NULL, p_appointment,
                COALESCE(v_name, 'Alguém') || ' agendou ' || COALESCE(v_appt.service_name, 'um serviço') || ' com ' ||
                COALESCE((SELECT pr.name FROM public.profiles pr WHERE pr.id = auth.uid()), 'alguém'));
        END IF;
    END IF;
    UPDATE public.story_booking_asks SET decision = p_decision, decided_at = now() WHERE appointment_id = p_appointment;
    RETURN jsonb_build_object('ok', true, 'decision', p_decision);
END;
$$;
REVOKE ALL ON FUNCTION public.story_booking_decide(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.story_booking_decide(uuid, text) TO authenticated;

-- perguntas pendentes da pessoa (só os dados que ela já vê no compromisso)
CREATE OR REPLACE FUNCTION public.story_booking_pending()
RETURNS TABLE (appointment_id uuid, actor_name text, service_name text, dia date, hora time, created_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT a.id, p.name, a.service_name, a.date, a.time, q.created_at
      FROM public.story_booking_asks q
      JOIN public.appointments a ON a.id = q.appointment_id
      JOIN public.profiles p ON p.id = q.actor_id
     WHERE q.provider_id = auth.uid() AND q.decided_at IS NULL AND a.status <> 'cancelled'
     ORDER BY q.created_at DESC
     LIMIT 50;
$$;
REVOKE ALL ON FUNCTION public.story_booking_pending() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.story_booking_pending() TO authenticated;

-- a pessoa escolhe o que fazer com os agendamentos dela: 'ask' | 'show' | 'hide'
CREATE OR REPLACE FUNCTION public.story_set_booking_mode(p_mode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'login_required'); END IF;
    IF p_mode NOT IN ('ask', 'show', 'hide') THEN RETURN jsonb_build_object('ok', false, 'error', 'bad_mode'); END IF;
    UPDATE public.profiles SET story_bookings_mode = p_mode WHERE id = auth.uid();
    RETURN jsonb_build_object('ok', true, 'mode', p_mode);
END;
$$;
REVOKE ALL ON FUNCTION public.story_set_booking_mode(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.story_set_booking_mode(text) TO authenticated;

-- o dono da loja liga/desliga os agendamentos públicos (vale para os próximos agendamentos)
CREATE OR REPLACE FUNCTION public.store_set_bookings_public(p_store uuid, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'login_required'); END IF;
    IF NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = p_store AND s.owner_id = auth.uid()) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'not_owner');
    END IF;
    UPDATE public.stores SET story_bookings_public = p_on WHERE id = p_store;
    RETURN jsonb_build_object('ok', true, 'on', p_on);
END;
$$;
REVOKE ALL ON FUNCTION public.store_set_bookings_public(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.store_set_bookings_public(uuid, boolean) TO authenticated;
