-- 20261222000100_notifications_delete.sql
-- Apagar avisos da própria pessoa (botão de apagar na página de Avisos da v4).
-- profile_notifications não tem política de exclusão: a remoção passa por esta função, que só mexe
-- nas linhas da própria pessoa (auth.uid()). Aditiva: nada existente muda. Reaplicável.

CREATE OR REPLACE FUNCTION public.delete_my_notifications(p_ids uuid[])
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    WITH apagados AS (
        DELETE FROM public.profile_notifications
        WHERE profile_id = auth.uid()
          AND p_ids IS NOT NULL
          AND id = ANY (p_ids)
        RETURNING 1
    )
    SELECT count(*)::integer FROM apagados;
$$;

REVOKE ALL ON FUNCTION public.delete_my_notifications(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_notifications(uuid[]) TO authenticated;
