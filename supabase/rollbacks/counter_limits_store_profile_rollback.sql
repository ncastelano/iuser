-- Desfaz a migration 20261130000176 (volta os contadores de loja e perfil a somar sem limite). Use só em emergência.
-- Os trechos abaixo são as versões de antes; a função de visita volta com o UPDATE direto.
CREATE OR REPLACE FUNCTION public.increment_store_view(store_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE new_count integer;
BEGIN
  UPDATE public.stores SET view_count = COALESCE(view_count, 0) + 1 WHERE id = store_id RETURNING view_count INTO new_count;
  RETURN new_count;
END; $$;

CREATE OR REPLACE FUNCTION public.increment_profile_view_count(profile_id_param uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE public.profiles SET view_count = COALESCE(view_count, 0) + 1 WHERE id = profile_id_param;
END; $$;

CREATE OR REPLACE FUNCTION public.increment_store_share_count(store_id uuid) RETURNS integer
LANGUAGE sql SECURITY DEFINER AS $$
  UPDATE stores SET share_count = share_count + 1 WHERE id = store_id RETURNING share_count;
$$;

CREATE OR REPLACE FUNCTION public.increment_profile_share_count(profile_id uuid) RETURNS integer
LANGUAGE sql SECURITY DEFINER AS $$
  UPDATE profiles SET share_count = share_count + 1 WHERE id = profile_id RETURNING share_count;
$$;

DO $$
DECLARE src text;
BEGIN
  src := pg_get_functiondef('public.record_store_visit(uuid,text,uuid,text,text,text,text)'::regprocedure);
  src := replace(src, 'IF public._view_count_once(''store'', p_store_id) THEN UPDATE public.stores SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_store_id; END IF;',
      'UPDATE public.stores SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_store_id;');
  EXECUTE src;
  src := pg_get_functiondef('public.record_profile_visit(uuid,text,uuid,text,text,text,text)'::regprocedure);
  src := replace(src, 'IF public._view_count_once(''profile'', p_profile_id) THEN UPDATE public.profiles SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_profile_id; END IF;',
      'UPDATE public.profiles SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_profile_id;');
  EXECUTE src;
END $$;

DROP FUNCTION IF EXISTS public._view_count_once(text, uuid);
