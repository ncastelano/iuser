-- 20261218000200 — FLASH SEM REPETIR (decisão do dono, 18/12/2026): "nunca repetir até acabar tudo"; "todos vejam de todos";
-- os filtros só FILTRAM (Seguindo, Me seguem, Perto de mim...). Hoje o feed não lembra o que a pessoa já viu, então ao entrar de novo
-- tudo volta. Esta migration cria o registro do que foi visto e a busca que entrega só o que ainda não foi visto.
--
--   flash_seen                tabela PRIVADA (sem acesso do app): quem viu qual flash/publicação e quando
--   mark_flash_seen(jsonb)    marca como visto (lista de {kind, id}; no máximo 60 por chamada; repetir não duplica)
--   get_flash_unseen(...)     anda pelo get_flash_filtered em lotes e devolve só o que ainda não foi visto por quem chama;
--                             devolve { items, next, done }: next = onde continuar, done = o feed daquele filtro acabou
--
-- A ordem continua a do feed (mais novo primeiro) e o filtro é o mesmo do get_flash_filtered; quem não está logado vê o feed
-- inteiro (não há o que lembrar). Sem a migration o app cai na busca de sempre.
-- Rollback: supabase/rollbacks/flash_no_repeat_rollback.sql

CREATE TABLE IF NOT EXISTS public.flash_seen (
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('flash', 'publication')),
    item_id uuid NOT NULL,
    seen_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, kind, item_id)
);
ALTER TABLE public.flash_seen ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.flash_seen FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.mark_flash_seen(p_items jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    uid uuid := auth.uid();
    it jsonb;
    n integer := 0;
BEGIN
    IF uid IS NULL OR jsonb_typeof(p_items) <> 'array' THEN RETURN 0; END IF;
    FOR it IN SELECT * FROM jsonb_array_elements(p_items) LIMIT 60 LOOP
        IF (it->>'kind') NOT IN ('flash', 'publication') OR (it->>'id') IS NULL THEN CONTINUE; END IF;
        BEGIN
            INSERT INTO public.flash_seen (profile_id, kind, item_id) VALUES (uid, it->>'kind', (it->>'id')::uuid)
            ON CONFLICT DO NOTHING;
            n := n + 1;
        EXCEPTION WHEN invalid_text_representation THEN
            CONTINUE;
        END;
    END LOOP;
    RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_flash_unseen(
    p_filter text DEFAULT 'all', p_limit integer DEFAULT 12, p_before timestamptz DEFAULT NULL,
    p_lat double precision DEFAULT NULL, p_lng double precision DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    uid uuid := auth.uid();
    lote integer := 60;
    tentativas integer := 0;
    cur timestamptz := p_before;
    out_items jsonb := '[]'::jsonb;
    n integer := 0;
    linhas integer;
    r record;
    feito boolean := false;
BEGIN
    IF p_limit IS NULL OR p_limit < 1 THEN p_limit := 12; END IF;
    LOOP
        linhas := 0;
        FOR r IN SELECT * FROM public.get_flash_filtered(p_filter, lote, cur, p_lat, p_lng) LOOP
            linhas := linhas + 1;
            cur := r.created_at;
            IF uid IS NULL OR NOT EXISTS (
                SELECT 1 FROM public.flash_seen s WHERE s.profile_id = uid AND s.kind = r.kind AND s.item_id = r.id
            ) THEN
                out_items := out_items || to_jsonb(r);
                n := n + 1;
                EXIT WHEN n >= p_limit;
            END IF;
        END LOOP;
        -- chegou ao fim do feed deste filtro (o lote veio menor que o pedido)
        IF linhas < lote THEN feito := true; EXIT; END IF;
        EXIT WHEN n >= p_limit;
        tentativas := tentativas + 1;
        -- limite de trabalho por chamada: se já passou por muita coisa vista, devolve o que tem e continua na próxima vez
        EXIT WHEN tentativas >= 6;
    END LOOP;
    RETURN jsonb_build_object('items', out_items, 'next', cur, 'done', feito);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_flash_seen(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_flash_seen(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.get_flash_unseen(text, integer, timestamptz, double precision, double precision) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_flash_unseen(text, integer, timestamptz, double precision, double precision) TO anon, authenticated;
