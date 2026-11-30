-- Contabilidade de VISUALIZAÇÕES (30/11/2026): uma função só para tudo que pode ser visto e hoje não contava
-- (flash, publicação no feed, página e play do digital, impressão de cartões, comunidade, fórum, outdoor, radar,
-- chamar motorista, perfil do veículo). Quem conta é SEMPRE o banco: o app só pede. Regras:
--   · uma pessoa logada conta 1 vez por item, por tipo e por dia (view_hits);
--   · visitante sem conta conta, mas com teto por item/tipo/hora (view_anon_buckets) — não infla sem limite;
--   · tipo desconhecido é recusado (lista fechada em view_kind_ok);
--   · lojas e painéis de dono NÃO entram aqui (o dono olhar o próprio painel não é visibilidade).
-- Tabelas sem acesso do app (tudo por função). Leitura pública só dos TOTAIS, por get_view_totals.

CREATE TABLE IF NOT EXISTS public.view_totals (
    kind text NOT NULL,
    ref_id uuid NOT NULL,
    total bigint NOT NULL DEFAULT 0,
    last_at timestamptz,
    PRIMARY KEY (kind, ref_id)
);

CREATE TABLE IF NOT EXISTS public.view_hits (
    kind text NOT NULL,
    ref_id uuid NOT NULL,
    actor uuid NOT NULL,
    day date NOT NULL,
    PRIMARY KEY (kind, ref_id, actor, day)
);

CREATE TABLE IF NOT EXISTS public.view_anon_buckets (
    kind text NOT NULL,
    ref_id uuid NOT NULL,
    hour timestamptz NOT NULL,
    n int NOT NULL DEFAULT 0,
    PRIMARY KEY (kind, ref_id, hour)
);

ALTER TABLE public.view_totals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.view_hits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.view_anon_buckets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.view_totals, public.view_hits, public.view_anon_buckets FROM PUBLIC, anon, authenticated;

-- Lista fechada dos tipos que contam (uma linha por superfície). Acrescentar tipo = editar esta função e o TS.
CREATE OR REPLACE FUNCTION public.view_kind_ok(p_kind text) RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
    SELECT p_kind IN (
        'flash',             -- flash visto no feed (cartão da frente)
        'publication',       -- publicação vista no feed de publicações do Flash
        'digital_page',      -- página de um produto digital (curso, música, programa)
        'digital_play',      -- começou a tocar/assistir um item digital (aula, faixa, prévia)
        'impression',        -- cartão de loja/produto/serviço/imóvel que apareceu numa lista ou vitrine
        'community',         -- sala de comunidade aberta
        'conversation',      -- conversa aberta (ref = id da conversa)
        'forum_idea',        -- ideia do fórum aberta
        'forum_release',     -- novidade do fórum aberta
        'outdoor',           -- página do Outdoor (ref = zero)
        'radar',             -- Radar aberto (ref = zero)
        'driver_call',       -- página de chamar motorista (ref = perfil do motorista)
        'vehicle'            -- página do veículo (ref = veículo)
    )
$$;

-- Registra uma ou mais visualizações do MESMO tipo. Devolve quantas foram contadas de fato.
CREATE OR REPLACE FUNCTION public.record_views(p_kind text, p_refs uuid[]) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_ref uuid;
    v_n int := 0;
    v_refs uuid[];
    v_hour timestamptz := date_trunc('hour', now());
    v_day date := (now() AT TIME ZONE 'America/Porto_Velho')::date;
    v_ins int;
    v_anon int;
BEGIN
    IF NOT public.view_kind_ok(p_kind) THEN RETURN 0; END IF;
    IF p_refs IS NULL OR cardinality(p_refs) = 0 THEN RETURN 0; END IF;
    -- no máximo 60 de uma vez (um cartão de lista é um item; a lista inteira cabe em poucas chamadas)
    v_refs := (SELECT array_agg(DISTINCT r) FROM unnest(p_refs[1:60]) AS r WHERE r IS NOT NULL);
    IF v_refs IS NULL THEN RETURN 0; END IF;

    FOREACH v_ref IN ARRAY v_refs LOOP
        IF v_uid IS NOT NULL THEN
            -- logada: 1 por item, por tipo, por dia
            INSERT INTO public.view_hits (kind, ref_id, actor, day) VALUES (p_kind, v_ref, v_uid, v_day)
            ON CONFLICT DO NOTHING;
            GET DIAGNOSTICS v_ins = ROW_COUNT;
            IF v_ins = 0 THEN CONTINUE; END IF;
        ELSE
            -- visitante: teto por item/tipo/hora (não infla sem limite)
            INSERT INTO public.view_anon_buckets (kind, ref_id, hour, n) VALUES (p_kind, v_ref, v_hour, 1)
            ON CONFLICT (kind, ref_id, hour) DO UPDATE SET n = view_anon_buckets.n + 1
            WHERE view_anon_buckets.n < 200
            RETURNING n INTO v_anon;
            IF v_anon IS NULL THEN CONTINUE; END IF;
        END IF;

        INSERT INTO public.view_totals (kind, ref_id, total, last_at) VALUES (p_kind, v_ref, 1, now())
        ON CONFLICT (kind, ref_id) DO UPDATE SET total = view_totals.total + 1, last_at = now();
        v_n := v_n + 1;
    END LOOP;
    RETURN v_n;
END; $$;

-- Totais para a tela (só números: nunca quem viu).
CREATE OR REPLACE FUNCTION public.get_view_totals(p_kind text, p_refs uuid[]) RETURNS TABLE (ref_id uuid, total bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT t.ref_id, t.total FROM public.view_totals t
    WHERE public.view_kind_ok(p_kind) AND t.kind = p_kind AND t.ref_id = ANY (p_refs[1:200])
$$;

REVOKE ALL ON FUNCTION public.view_kind_ok(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.record_views(text, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_view_totals(text, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.view_kind_ok(text) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.record_views(text, uuid[]) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_view_totals(text, uuid[]) TO anon, authenticated, service_role;
