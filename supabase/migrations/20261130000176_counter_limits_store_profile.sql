-- Auditoria de 30/11/2026, item A2: contadores de visita e compartilhamento de loja e perfil podiam ser inflados sem limite.
-- Antes: record_store_visit e record_profile_visit (executáveis por anon) somavam view_count direto, e a proteção da loja
-- dependia só de session_id/anonymous_id que o próprio cliente manda (um script troca o id e passa do limite).
-- As funções increment_store_view, increment_profile_view_count, increment_store_share_count e increment_profile_share_count
-- também somavam sem nenhum limite.
-- Agora:
--   · visualização (loja e perfil) conta NO MÁXIMO 1 vez por pessoa logada por dia (view_hits, da migration ...170);
--     visitante sem conta conta com teto de 200 por hora por item (view_anon_buckets);
--   · compartilhamento (loja e perfil) segue a regra do produto: 1 por pessoa logada por item (_counter_allow), anônimo não conta;
--   · o registro de visitas (store_visits / profile_visits) continua igual: só o CONTADOR passou a ter limite.
-- Rollback: supabase/rollbacks/counter_limits_store_profile_rollback.sql · Cenários: supabase/tests/counter_limits_scenarios.sql

-- 1) regra única para visualização: devolve true só quando a visualização deve contar
CREATE OR REPLACE FUNCTION public._view_count_once(p_kind text, p_ref uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_day date := (now() AT TIME ZONE 'America/Porto_Velho')::date;
    v_hour timestamptz := date_trunc('hour', now());
    v_ins int;
    v_n int;
BEGIN
    IF p_ref IS NULL THEN RETURN false; END IF;
    IF v_uid IS NOT NULL THEN
        INSERT INTO public.view_hits (kind, ref_id, actor, day) VALUES (p_kind, p_ref, v_uid, v_day)
        ON CONFLICT DO NOTHING;
        GET DIAGNOSTICS v_ins = ROW_COUNT;
        RETURN v_ins > 0;
    END IF;
    INSERT INTO public.view_anon_buckets (kind, ref_id, hour, n) VALUES (p_kind, p_ref, v_hour, 1)
    ON CONFLICT (kind, ref_id, hour) DO UPDATE SET n = view_anon_buckets.n + 1
    WHERE view_anon_buckets.n < 200
    RETURNING n INTO v_n;
    RETURN v_n IS NOT NULL;
END; $$;
REVOKE ALL ON FUNCTION public._view_count_once(text, uuid) FROM PUBLIC, anon, authenticated;

-- 2) as quatro funções de contador (chamáveis direto pela API)
CREATE OR REPLACE FUNCTION public.increment_store_view(store_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE new_count integer;
BEGIN
    IF public._view_count_once('store', store_id) THEN
        UPDATE public.stores SET view_count = COALESCE(view_count, 0) + 1 WHERE id = store_id RETURNING view_count INTO new_count;
    ELSE
        SELECT view_count INTO new_count FROM public.stores WHERE id = store_id;
    END IF;
    RETURN new_count;
END; $$;

CREATE OR REPLACE FUNCTION public.increment_profile_view_count(profile_id_param uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF public._view_count_once('profile', profile_id_param) THEN
        UPDATE public.profiles SET view_count = COALESCE(view_count, 0) + 1 WHERE id = profile_id_param;
    END IF;
END; $$;

CREATE OR REPLACE FUNCTION public.increment_store_share_count(store_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v integer;
BEGIN
    IF public._counter_allow('store_share', store_id, false) THEN
        UPDATE public.stores SET share_count = COALESCE(share_count, 0) + 1 WHERE id = store_id RETURNING share_count INTO v;
    ELSE
        SELECT share_count INTO v FROM public.stores WHERE id = store_id;
    END IF;
    RETURN v;
END; $$;

CREATE OR REPLACE FUNCTION public.increment_profile_share_count(profile_id uuid) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v integer;
BEGIN
    IF public._counter_allow('profile_share', profile_id, false) THEN
        UPDATE public.profiles SET share_count = COALESCE(share_count, 0) + 1 WHERE id = profile_id RETURNING share_count INTO v;
    ELSE
        SELECT share_count INTO v FROM public.profiles WHERE id = profile_id;
    END IF;
    RETURN v;
END; $$;

-- 3) o registro de visitas soma o contador pela regra nova (troca só o UPDATE; o resto da função fica igual)
DO $$
DECLARE src text; n int;
BEGIN
    src := pg_get_functiondef('public.record_store_visit(uuid,text,uuid,text,text,text,text)'::regprocedure);
    n := (length(src) - length(replace(src, 'UPDATE public.stores SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_store_id;', ''))) / length('UPDATE public.stores SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_store_id;');
    IF n <> 1 THEN RAISE EXCEPTION 'record_store_visit mudou: não achei o UPDATE esperado (%)', n; END IF;
    src := replace(src, 'UPDATE public.stores SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_store_id;',
        'IF public._view_count_once(''store'', p_store_id) THEN UPDATE public.stores SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_store_id; END IF;');
    EXECUTE src;

    src := pg_get_functiondef('public.record_profile_visit(uuid,text,uuid,text,text,text,text)'::regprocedure);
    n := (length(src) - length(replace(src, 'UPDATE public.profiles SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_profile_id;', ''))) / length('UPDATE public.profiles SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_profile_id;');
    IF n <> 1 THEN RAISE EXCEPTION 'record_profile_visit mudou: não achei o UPDATE esperado (%)', n; END IF;
    src := replace(src, 'UPDATE public.profiles SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_profile_id;',
        'IF public._view_count_once(''profile'', p_profile_id) THEN UPDATE public.profiles SET view_count = COALESCE(view_count, 0) + 1 WHERE id = p_profile_id; END IF;');
    EXECUTE src;
END $$;
