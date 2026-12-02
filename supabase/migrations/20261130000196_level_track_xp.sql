-- iUser Conquistas, etapa 4 — XP mínimo de cada nível da graduação (Admin → Graduação), com as mesmas regras de ordem.
-- Só o serviço (rota /api/admin/graduation, administrador geral) chama. Cada mudança é auditada.
-- Regras: o 1º nível (Inicial) fica com 0 XP; cada nível precisa ter mais XP que o anterior e menos que o próximo.
-- Rollback: supabase/rollbacks/level_track_xp_rollback.sql

CREATE OR REPLACE FUNCTION public.admin_set_level_track_xp(p_admin uuid, p_id uuid, p_xp integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_lvl public.network_levels; v_prev integer; v_next integer; v_first_id uuid; v_old integer;
BEGIN
    IF p_xp IS NULL OR p_xp < 0 OR p_xp > 10000000 THEN
        RAISE EXCEPTION 'O XP do nível precisa ser um número entre 0 e 10.000.000' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO v_lvl FROM public.network_levels WHERE id = p_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Nível não encontrado' USING ERRCODE = 'P0002'; END IF;
    SELECT id INTO v_first_id FROM public.network_levels WHERE is_active ORDER BY level_order LIMIT 1;
    IF v_lvl.id = v_first_id AND p_xp <> 0 THEN
        RAISE EXCEPTION 'O primeiro nível (inicial) começa com 0 XP — todo mundo começa nele' USING ERRCODE = '22023';
    END IF;
    SELECT min_track_xp INTO v_prev FROM public.network_levels WHERE level_order < v_lvl.level_order ORDER BY level_order DESC LIMIT 1;
    SELECT min_track_xp INTO v_next FROM public.network_levels WHERE level_order > v_lvl.level_order ORDER BY level_order ASC LIMIT 1;
    IF v_prev IS NOT NULL AND p_xp <= v_prev THEN
        RAISE EXCEPTION 'XP precisa ser maior que o do nível anterior (%)', v_prev USING ERRCODE = '22023';
    END IF;
    IF v_next IS NOT NULL AND p_xp >= v_next THEN
        RAISE EXCEPTION 'XP precisa ser menor que o do próximo nível (%)', v_next USING ERRCODE = '22023';
    END IF;
    v_old := v_lvl.min_track_xp;
    UPDATE public.network_levels SET min_track_xp = p_xp, updated_at = now() WHERE id = p_id;
    INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
    VALUES ('graduation', 'min_track_xp:' || v_lvl.name, jsonb_build_object('min_track_xp', v_old), jsonb_build_object('min_track_xp', p_xp), p_admin);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_level_track_xp(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
