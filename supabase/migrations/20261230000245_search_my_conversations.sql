-- Busca nas conversas (pessoa): acha contatos, salas e participantes pelo nome e as MENSAGENS pelo texto.
-- Só mostra conversas em que a própria pessoa participa (conversas diretas como cliente ou dona do perfil/loja,
-- e grupos com membro ativo). Ignora mensagens apagadas, ocultadas para a pessoa e de visualização única.
-- Sem acento e sem maiúsculas (unaccent), como a busca da home.

CREATE OR REPLACE FUNCTION public.search_my_conversations(p_term text, p_limit integer DEFAULT 40)
RETURNS TABLE (
    kind text,
    conversation_id uuid,
    message_id uuid,
    title text,
    other_slug text,
    other_avatar text,
    other_is_store boolean,
    is_group boolean,
    snippet text,
    sender_name text,
    sent_at timestamptz,
    score integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_user uuid := auth.uid();
    t text := btrim(coalesce(p_term, ''));
    pat text;
    lim integer := LEAST(GREATEST(COALESCE(p_limit, 40), 1), 100);
BEGIN
    IF v_user IS NULL OR length(t) < 2 THEN RETURN; END IF;
    pat := '%' || replace(replace(replace(public.unaccent(lower(t)), '\', '\\'), '%', '\%'), '_', '\_') || '%';

    RETURN QUERY
    WITH mine AS (
        -- conversas diretas: eu sou o cliente, ou a dona do perfil/loja
        SELECT c.id AS cid, false AS grupo,
               CASE WHEN c.customer_id <> v_user THEN cp.name WHEN c.store_id IS NOT NULL THEN st.name ELSE op.name END AS nome,
               CASE WHEN c.customer_id <> v_user THEN cp."profileSlug" WHEN c.store_id IS NOT NULL THEN st."storeSlug" ELSE op."profileSlug" END AS slug,
               CASE WHEN c.customer_id <> v_user THEN cp.avatar_url WHEN c.store_id IS NOT NULL THEN st.logo_url ELSE op.avatar_url END AS foto,
               (c.customer_id = v_user AND c.store_id IS NOT NULL) AS loja,
               NULL::text AS titulo,
               c.last_message_at AS ultima
        FROM public.conversations c
        JOIN public.profiles cp ON cp.id = c.customer_id
        LEFT JOIN public.profiles op ON op.id = c.owner_profile_id
        LEFT JOIN public.stores st ON st.id = c.store_id
        WHERE c.kind = 'direct' AND (c.customer_id = v_user OR c.owner_profile_id = v_user)
        UNION ALL
        -- grupos: eu sou membro ativo
        SELECT c.id, true, NULL::text, NULL::text, c.avatar_url, false, c.title, c.last_message_at
        FROM public.conversations c
        JOIN public.conversation_members cm ON cm.conversation_id = c.id AND cm.profile_id = v_user AND cm.status = 'active'
        WHERE c.kind = 'group'
    ),
    contatos AS (
        SELECT m.cid, m.grupo, m.nome, m.slug, m.foto, m.loja, m.titulo, m.ultima,
               (CASE WHEN m.grupo THEN m.titulo ELSE m.nome END) AS rotulo,
               (SELECT string_agg(p.name, ' ') FROM public.conversation_members x
                    JOIN public.profiles p ON p.id = x.profile_id
                 WHERE x.conversation_id = m.cid AND x.status = 'active') AS membros
        FROM mine m
    ),
    achados AS (
        SELECT c.*,
               (CASE WHEN public.unaccent(lower(COALESCE(c.rotulo, ''))) LIKE pat THEN 3
                     WHEN public.unaccent(lower(COALESCE(c.slug, ''))) LIKE pat THEN 2
                     ELSE 1 END) AS pts
        FROM contatos c
        WHERE public.unaccent(lower(COALESCE(c.rotulo, ''))) LIKE pat
           OR public.unaccent(lower(COALESCE(c.slug, ''))) LIKE pat
           OR public.unaccent(lower(COALESCE(c.membros, ''))) LIKE pat
    ),
    msgs AS (
        SELECT m.id, m.conversation_id, m.content, m.created_at, m.sender_id, c.grupo, c.rotulo, c.slug, c.foto, c.loja
        FROM public.direct_messages m
        JOIN contatos c ON c.cid = m.conversation_id
        WHERE m.kind = 'text' AND m.deleted_at IS NULL AND NOT m.view_once
          AND public.unaccent(lower(m.content)) LIKE pat
          AND NOT EXISTS (SELECT 1 FROM public.direct_message_hidden h WHERE h.message_id = m.id AND h.profile_id = v_user)
        ORDER BY m.created_at DESC
        LIMIT lim
    )
    (SELECT 'contact'::text, a.cid, NULL::uuid, a.rotulo, a.slug, a.foto, a.loja, a.grupo,
           NULL::text, NULL::text, COALESCE(a.ultima, now()), a.pts
    FROM achados a
    ORDER BY a.pts DESC, COALESCE(a.ultima, now()) DESC
    LIMIT lim)
    UNION ALL
    (SELECT 'message'::text, g.conversation_id, g.id, g.rotulo, g.slug, g.foto, g.loja, g.grupo,
           left(g.content, 160), CASE WHEN g.grupo THEN (SELECT p.name FROM public.profiles p WHERE p.id = g.sender_id) END,
           g.created_at, 0
    FROM msgs g
    ORDER BY g.created_at DESC);
END;
$function$;

REVOKE ALL ON FUNCTION public.search_my_conversations(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.search_my_conversations(text, integer) TO authenticated;
