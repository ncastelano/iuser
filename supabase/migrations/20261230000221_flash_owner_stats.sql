-- 20261230000221_flash_owner_stats.sql
-- Painel do dono de um flash: quantas pessoas viram e algumas fotos de quem viu.
-- Só o dono do flash lê (qualquer outra pessoa recebe 42501). Não devolve nada de quem viu além de nome, @ e foto.
-- Rollback: supabase/rollbacks/flash_owner_stats_rollback.sql

CREATE OR REPLACE FUNCTION public.flash_owner_stats(p_flash uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_owner uuid;
    v jsonb;
BEGIN
    SELECT author_id INTO v_owner FROM public.flashes WHERE id = p_flash;
    IF v_owner IS NULL OR v_owner IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'Só o dono do flash vê estas informações.' USING ERRCODE = '42501', HINT = 'not_owner';
    END IF;

    SELECT jsonb_build_object(
        'views', (SELECT count(*) FROM public.item_visits WHERE target_type = 'flash' AND target_id = p_flash),
        'viewers', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'slug', p."profileSlug", 'avatar', p.avatar_url) ORDER BY p.name)
            FROM (
                SELECT DISTINCT iv.viewer_id
                FROM public.item_visits iv
                WHERE iv.target_type = 'flash' AND iv.target_id = p_flash AND iv.viewer_id IS NOT NULL
                LIMIT 12
            ) quem
            JOIN public.profiles p ON p.id = quem.viewer_id
        ), '[]'::jsonb)
    ) INTO v;
    RETURN v;
END $$;

REVOKE ALL ON FUNCTION public.flash_owner_stats(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.flash_owner_stats(uuid) TO authenticated;
