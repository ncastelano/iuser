-- Histórias do iUser no Flash — passo 1 (tabela, gatilhos, contar entrada, esconder, leitura).
-- Regras: docs/decisions/0010-historias-do-iuser-no-flash.md
-- O banco escreve as histórias (gatilhos). O app só chama as funções abaixo.
-- Tipos desta migração: pessoa_entrou, loja_abriu, produto_publicado, servico_publicado,
-- publicacao_feita, veiculo_cadastrado, venda_loja, servico_feito.
-- Agendamentos (itens 9 e 10) entram no passo 2, com a configuração da loja e do perfil.

CREATE TABLE IF NOT EXISTS public.iuser_stories (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL CHECK (kind IN (
        'pessoa_entrou', 'loja_abriu', 'produto_publicado', 'servico_publicado',
        'publicacao_feita', 'veiculo_cadastrado', 'venda_loja', 'servico_feito')),
    actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    store_id uuid REFERENCES public.stores(id) ON DELETE CASCADE,
    ref_id uuid NOT NULL,
    text text NOT NULL CHECK (char_length(text) BETWEEN 1 AND 300),
    hidden_all boolean NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(),
    -- um acontecimento vira no máximo uma história (exceto "pessoa_entrou", que tem ref_id novo a cada toque)
    CONSTRAINT iuser_stories_once UNIQUE (kind, ref_id)
);

CREATE INDEX IF NOT EXISTS iuser_stories_recent_idx ON public.iuser_stories (created_at DESC) WHERE hidden_all = false;
CREATE INDEX IF NOT EXISTS iuser_stories_actor_idx ON public.iuser_stories (actor_id, created_at DESC);

-- quem o autor escondeu (só para algumas pessoas)
CREATE TABLE IF NOT EXISTS public.iuser_story_hides (
    story_id uuid NOT NULL REFERENCES public.iuser_stories(id) ON DELETE CASCADE,
    viewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (story_id, viewer_id)
);

ALTER TABLE public.iuser_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iuser_story_hides ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.iuser_stories FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.iuser_story_hides FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Publicar (interno): só o banco chama. Confere o autor, a loja, o limite por dia e não repete.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._story_publish(p_kind text, p_actor uuid, p_store uuid, p_ref uuid, p_text text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_actor IS NULL OR p_ref IS NULL OR p_text IS NULL OR btrim(p_text) = '' THEN
        RETURN;
    END IF;
    -- autor precisa estar ativo e sem bloqueio
    IF NOT EXISTS (SELECT 1 FROM public.profiles p
                    WHERE p.id = p_actor AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)) THEN
        RETURN;
    END IF;
    -- loja precisa estar ativa e não privada
    IF p_store IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.stores s
                    WHERE s.id = p_store AND s.is_active AND NOT COALESCE(s.is_private, false)) THEN
        RETURN;
    END IF;
    -- limite de histórias por pessoa por dia (proposta: 30)
    IF (SELECT count(*) FROM public.iuser_stories i
         WHERE i.actor_id = p_actor AND i.created_at > now() - interval '1 day') >= 30 THEN
        RETURN;
    END IF;
    INSERT INTO public.iuser_stories (kind, actor_id, store_id, ref_id, text)
    VALUES (p_kind, p_actor, p_store, p_ref, left(btrim(p_text), 300))
    ON CONFLICT (kind, ref_id) DO NOTHING;
END;
$$;
REVOKE ALL ON FUNCTION public._story_publish(text, uuid, uuid, uuid, text) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Gatilhos: cada um monta o texto com o nome público (nunca telefone, endereço, placa ou valor).
-- ---------------------------------------------------------------------------

-- loja abriu (primeira vez que fica ativa)
CREATE OR REPLACE FUNCTION public._story_store_opened() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF NEW.is_active AND (TG_OP = 'INSERT' OR OLD.is_active IS DISTINCT FROM true) THEN
        PERFORM public._story_publish('loja_abriu', NEW.owner_id, NEW.id, NEW.id,
            COALESCE(NEW.name, 'Uma loja') || ' abriu no iUser');
    END IF;
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- uma falha na história nunca pode derrubar a venda, o pedido, o agendamento ou o cadastro
    RAISE WARNING 'historias (%): % %', TG_NAME, SQLSTATE, SQLERRM;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._story_store_opened() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS iuser_story_store_opened ON public.stores;
CREATE TRIGGER iuser_story_store_opened AFTER INSERT OR UPDATE OF is_active ON public.stores
    FOR EACH ROW EXECUTE FUNCTION public._story_store_opened();

-- produto, serviço e publicação que entram no ar
CREATE OR REPLACE FUNCTION public._story_product_live() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_actor uuid;
    v_author text;
    v_kind text;
    v_text text;
BEGIN
    IF NOT NEW.is_active THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' AND OLD.is_active IS NOT DISTINCT FROM true AND OLD.listing_type IS NOT DISTINCT FROM NEW.listing_type THEN
        RETURN NEW;
    END IF;
    -- desapego (usado) e combo de loja ficam de fora
    IF NEW.listing_type = 'desapego' OR COALESCE(NEW.is_combo, false) THEN RETURN NEW; END IF;

    IF NEW.store_id IS NOT NULL THEN
        SELECT s.owner_id, s.name INTO v_actor, v_author FROM public.stores s WHERE s.id = NEW.store_id;
    ELSE
        v_actor := NEW.owner_id;
        SELECT p.name INTO v_author FROM public.profiles p WHERE p.id = NEW.owner_id;
    END IF;
    v_author := COALESCE(v_author, 'Alguém');

    IF NEW.listing_type = 'publication' THEN
        v_kind := 'publicacao_feita';
        v_text := v_author || ' fez uma publicação: ' || COALESCE(NEW.name, '');
    ELSIF NEW.listing_type = 'service_offer' OR (NEW.type = 'service' AND NEW.listing_type = 'sale') THEN
        v_kind := 'servico_publicado';
        v_text := v_author || ' passou a oferecer ' || COALESCE(NEW.name, 'um serviço');
    ELSIF NEW.listing_type = 'sale' AND NEW.type IN ('physical', 'digital') THEN
        v_kind := 'produto_publicado';
        v_text := v_author || ' colocou ' || COALESCE(NEW.name, 'um produto') || ' à venda';
    ELSE
        RETURN NEW;
    END IF;

    PERFORM public._story_publish(v_kind, v_actor, NEW.store_id, NEW.id, v_text);
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- uma falha na história nunca pode derrubar a venda, o pedido, o agendamento ou o cadastro
    RAISE WARNING 'historias (%): % %', TG_NAME, SQLSTATE, SQLERRM;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._story_product_live() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS iuser_story_product_live ON public.products;
CREATE TRIGGER iuser_story_product_live AFTER INSERT OR UPDATE OF is_active, listing_type ON public.products
    FOR EACH ROW EXECUTE FUNCTION public._story_product_live();

-- veículo cadastrado (sem placa)
CREATE OR REPLACE FUNCTION public._story_vehicle_added() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_name text;
BEGIN
    SELECT p.name INTO v_name FROM public.profiles p WHERE p.id = NEW.driver_id;
    PERFORM public._story_publish('veiculo_cadastrado', NEW.driver_id, NULL, NEW.id,
        COALESCE(v_name, 'Um motorista') || ' cadastrou um veículo'
        || COALESCE(': ' || NULLIF(btrim(COALESCE(NEW.car_brand, '') || ' ' || COALESCE(NEW.car_model, '')), ''), ''));
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- uma falha na história nunca pode derrubar a venda, o pedido, o agendamento ou o cadastro
    RAISE WARNING 'historias (%): % %', TG_NAME, SQLSTATE, SQLERRM;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._story_vehicle_added() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS iuser_story_vehicle_added ON public.driver_vehicles;
CREATE TRIGGER iuser_story_vehicle_added AFTER INSERT ON public.driver_vehicles
    FOR EACH ROW EXECUTE FUNCTION public._story_vehicle_added();

-- venda da loja (sem dizer o comprador nem o valor)
CREATE OR REPLACE FUNCTION public._story_sale() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_owner uuid; v_store text;
BEGIN
    IF NEW.store_id IS NULL OR NEW.status IS DISTINCT FROM 'paid' THEN RETURN NEW; END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'paid' THEN RETURN NEW; END IF;
    SELECT s.owner_id, s.name INTO v_owner, v_store FROM public.stores s WHERE s.id = NEW.store_id;
    PERFORM public._story_publish('venda_loja', v_owner, NEW.store_id, NEW.id,
        COALESCE(v_store, 'Uma loja') || ' fez uma venda');
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- uma falha na história nunca pode derrubar a venda, o pedido, o agendamento ou o cadastro
    RAISE WARNING 'historias (%): % %', TG_NAME, SQLSTATE, SQLERRM;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._story_sale() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS iuser_story_sale ON public.orders;
CREATE TRIGGER iuser_story_sale AFTER INSERT OR UPDATE OF status ON public.orders
    FOR EACH ROW EXECUTE FUNCTION public._story_sale();

-- serviço feito (sem dizer quem foi atendido)
CREATE OR REPLACE FUNCTION public._story_service_done() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_actor uuid; v_name text; v_store text;
BEGIN
    IF NEW.completed_at IS NULL OR OLD.completed_at IS NOT NULL THEN RETURN NEW; END IF;
    IF NEW.store_id IS NOT NULL THEN
        SELECT s.owner_id, s.name INTO v_actor, v_store FROM public.stores s WHERE s.id = NEW.store_id;
        v_name := COALESCE(v_store, 'Uma loja');
    ELSE
        v_actor := COALESCE(NEW.provider_profile_id, NEW.owner_id);
        SELECT p.name INTO v_name FROM public.profiles p WHERE p.id = v_actor;
        v_name := COALESCE(v_name, 'Um profissional');
    END IF;
    PERFORM public._story_publish('servico_feito', v_actor, NEW.store_id, NEW.id,
        v_name || ' concluiu ' || COALESCE(NEW.service_name, 'um serviço'));
    RETURN NEW;
EXCEPTION WHEN OTHERS THEN
    -- uma falha na história nunca pode derrubar a venda, o pedido, o agendamento ou o cadastro
    RAISE WARNING 'historias (%): % %', TG_NAME, SQLSTATE, SQLERRM;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public._story_service_done() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS iuser_story_service_done ON public.appointments;
CREATE TRIGGER iuser_story_service_done AFTER UPDATE OF completed_at ON public.appointments
    FOR EACH ROW EXECUTE FUNCTION public._story_service_done();

-- ---------------------------------------------------------------------------
-- "Contar que entrei": o próprio perfil aperta o botão (a cada toque vira uma história nova)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.story_join_iuser()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_name text;
    v_id uuid := gen_random_uuid();
    v_n int;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'login_required');
    END IF;
    SELECT p.name INTO v_name FROM public.profiles p
     WHERE p.id = v_uid AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false);
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'error', 'profile_unavailable');
    END IF;
    SELECT count(*) INTO v_n FROM public.iuser_stories i
     WHERE i.actor_id = v_uid AND i.created_at > now() - interval '1 day';
    IF v_n >= 30 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'daily_limit');
    END IF;
    INSERT INTO public.iuser_stories (kind, actor_id, store_id, ref_id, text)
    VALUES ('pessoa_entrou', v_uid, NULL, v_id, COALESCE(v_name, 'Alguém') || ' entrou no iUser');
    RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;
REVOKE ALL ON FUNCTION public.story_join_iuser() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.story_join_iuser() TO authenticated;

-- ---------------------------------------------------------------------------
-- Esconder, mostrar de novo e apagar: só o autor (ou o dono da loja)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public._story_mine(p_story uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.iuser_stories i
          LEFT JOIN public.stores s ON s.id = i.store_id
         WHERE i.id = p_story
           AND (i.actor_id = auth.uid() OR s.owner_id = auth.uid())
    );
$$;
REVOKE ALL ON FUNCTION public._story_mine(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public._story_mine(uuid) TO authenticated;

-- p_viewer nulo = esconder de todos (ou mostrar de novo); com p_viewer = só para aquela pessoa
CREATE OR REPLACE FUNCTION public.story_set_visibility(p_story uuid, p_hidden boolean, p_viewer uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'login_required'); END IF;
    IF NOT public._story_mine(p_story) THEN RETURN jsonb_build_object('ok', false, 'error', 'not_owner'); END IF;
    IF p_viewer IS NULL THEN
        UPDATE public.iuser_stories SET hidden_all = p_hidden WHERE id = p_story;
    ELSIF p_hidden THEN
        INSERT INTO public.iuser_story_hides (story_id, viewer_id) VALUES (p_story, p_viewer) ON CONFLICT DO NOTHING;
    ELSE
        DELETE FROM public.iuser_story_hides WHERE story_id = p_story AND viewer_id = p_viewer;
    END IF;
    RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.story_set_visibility(uuid, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.story_set_visibility(uuid, boolean, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.story_delete(p_story uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF auth.uid() IS NULL THEN RETURN jsonb_build_object('ok', false, 'error', 'login_required'); END IF;
    IF NOT public._story_mine(p_story) THEN RETURN jsonb_build_object('ok', false, 'error', 'not_owner'); END IF;
    DELETE FROM public.iuser_stories WHERE id = p_story;
    RETURN jsonb_build_object('ok', true);
END;
$$;
REVOKE ALL ON FUNCTION public.story_delete(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.story_delete(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- Leitura pública: só campos públicos. Some o escondido, a conta bloqueada, a loja inativa ou privada.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_iuser_stories(p_limit integer DEFAULT 12, p_before timestamptz DEFAULT NULL)
RETURNS TABLE (
    id uuid, kind text, text text, created_at timestamptz,
    actor_name text, actor_slug text, actor_avatar text,
    store_name text, store_slug text, store_logo text, mine boolean
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT i.id, i.kind, i.text, i.created_at,
           p.name, p."profileSlug", p.avatar_url,
           s.name, s."storeSlug", s.logo_url,
           (i.actor_id = auth.uid() OR s.owner_id = auth.uid()) AS mine
      FROM public.iuser_stories i
      JOIN public.profiles p ON p.id = i.actor_id
      LEFT JOIN public.stores s ON s.id = i.store_id
     WHERE i.hidden_all = false
       AND (p_before IS NULL OR i.created_at < p_before)
       AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)
       AND (i.store_id IS NULL OR (s.is_active AND NOT COALESCE(s.is_private, false)))
       AND NOT EXISTS (SELECT 1 FROM public.iuser_story_hides h
                        WHERE h.story_id = i.id AND h.viewer_id = auth.uid())
     ORDER BY i.created_at DESC
     LIMIT LEAST(GREATEST(COALESCE(p_limit, 12), 1), 60);
$$;
REVOKE ALL ON FUNCTION public.get_iuser_stories(integer, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_iuser_stories(integer, timestamptz) TO anon, authenticated;
