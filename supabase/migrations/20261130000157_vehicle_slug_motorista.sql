-- 20261130000157 — endereço do veículo: motorista-<@ do motorista>, com -2, -3 para o 2º e 3º veículo (28/11/2026).
-- O endereço NÃO muda quando o modelo do carro muda. Os endereços antigos ficam em driver_vehicles.old_slugs e o proxy redireciona.
-- Rollback: supabase/rollbacks/vehicle_slug_motorista_rollback.sql
CREATE OR REPLACE FUNCTION public._build_vehicle_slug(p_model text, p_plate text, p_kind text, p_driver uuid, p_vehicle uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_prof text; v_base text; v_try text; v_idx int; n int := 1;
BEGIN
    SELECT "profileSlug" INTO v_prof FROM public.profiles WHERE id = p_driver;
    v_base := 'motorista-' || coalesce(nullif(lower(v_prof), ''), 'veiculo');
    -- o 1º veículo da pessoa usa o endereço puro; o 2º, o 3º... ganham -2, -3
    SELECT count(*) + 1 INTO v_idx FROM public.driver_vehicles WHERE driver_id = p_driver AND (p_vehicle IS NULL OR id <> p_vehicle);
    v_try := CASE WHEN v_idx <= 1 THEN v_base ELSE v_base || '-' || v_idx END;
    WHILE public._slug_taken(v_try, p_vehicle) LOOP
        n := n + 1;
        v_try := v_base || '-' || (v_idx + n - 1);
    END LOOP;
    RETURN v_try;
END; $function$;

-- os veículos que já existem ganham o endereço novo (pela ordem de cadastro); o antigo fica guardado para redirecionar
DO $$
DECLARE r record; v_new text;
BEGIN
    -- 0) guarda o endereço ATUAL de cada veículo em old_slugs ANTES de trocar (o proxy redireciona o antigo)
    UPDATE public.driver_vehicles
       SET old_slugs = array_append(COALESCE(old_slugs, '{}'::text[]), vehicle_slug)
     WHERE vehicle_slug IS NOT NULL AND NOT (vehicle_slug = ANY (COALESCE(old_slugs, '{}'::text[])));
    -- 1) tira todos do caminho (evita colisão no índice único enquanto troca)
    UPDATE public.driver_vehicles SET vehicle_slug = 'tmp-' || id::text WHERE vehicle_slug IS NOT NULL;
    -- 2) dá o endereço novo, pessoa a pessoa, pela ordem de atualização
    FOR r IN SELECT v.id, v.driver_id FROM public.driver_vehicles v ORDER BY v.driver_id, v.updated_at, v.id LOOP
        SELECT x INTO v_new FROM (SELECT public._build_vehicle_slug(NULL, NULL, NULL, r.driver_id, r.id) AS x) q;
        UPDATE public.driver_vehicles SET vehicle_slug = v_new WHERE id = r.id;
    END LOOP;
END $$;
