-- Resumo de cada dono da lista de conversas: quantos flashs (ou publicações) dele eu ainda não vi
-- e o título (trecho) do último. Só conta o que o feed mostra (sem o oculto, sem conta bloqueada/inativa,
-- sem loja fechada ou privada) e só para a própria pessoa logada.
-- O status online NÃO mora aqui: sai de get_last_seen_for, que já respeita a visibilidade de cada pessoa.

CREATE OR REPLACE FUNCTION public.get_conversation_owner_summary(p_profile_ids uuid[], p_store_ids uuid[])
RETURNS TABLE (
    owner_id uuid,
    owner_kind text,
    presence_profile_id uuid,
    unseen integer,
    last_title text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    WITH visiveis AS (
        SELECT f.id, f.content, f.created_at,
               CASE WHEN f.store_id IS NULL THEN f.author_id ELSE f.store_id END AS dono,
               CASE WHEN f.store_id IS NULL THEN 'profile' ELSE 'store' END AS tipo,
               CASE WHEN f.store_id IS NULL THEN f.author_id ELSE s.owner_id END AS quem
        FROM public.flashes f
        JOIN public.profiles p ON p.id = f.author_id
        LEFT JOIN public.stores s ON s.id = f.store_id
        WHERE auth.uid() IS NOT NULL
          AND COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)
          AND NOT public._is_hidden('flash', f.id)
          AND (
              (f.store_id IS NULL AND f.author_id = ANY (COALESCE(p_profile_ids, '{}'::uuid[])))
              OR (f.store_id IS NOT NULL AND f.store_id = ANY (COALESCE(p_store_ids, '{}'::uuid[]))
                  AND s.is_active AND NOT COALESCE(s.is_private, false))
          )
    ),
    ultimo AS (
        SELECT DISTINCT ON (dono) dono, tipo, quem, content
        FROM visiveis
        ORDER BY dono, created_at DESC
    ),
    nao_vistos AS (
        SELECT v.dono, v.tipo, count(*)::integer AS qtd
        FROM visiveis v
        WHERE NOT EXISTS (
            SELECT 1 FROM public.flash_seen s
            WHERE s.profile_id = auth.uid() AND s.item_id = v.id
        )
        GROUP BY v.dono, v.tipo
    )
    SELECT COALESCE(u.dono, n.dono) AS owner_id,
           COALESCE(u.tipo, n.tipo) AS owner_kind,
           u.quem AS presence_profile_id,
           COALESCE(n.qtd, 0) AS unseen,
           left(btrim(u.content), 60) AS last_title
    FROM ultimo u
    FULL OUTER JOIN nao_vistos n ON n.dono = u.dono AND n.tipo = u.tipo;
$function$;

REVOKE ALL ON FUNCTION public.get_conversation_owner_summary(uuid[], uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_conversation_owner_summary(uuid[], uuid[]) TO authenticated;
