-- Relatórios da CSP em modo "só observar" (next.config.js, Content-Security-Policy-Report-Only), guardados no banco.
-- Motivo: o plano Hobby da Vercel não guarda logs de execução, então não dá para contar os [CSP] nos logs.
-- Guarda UM contador por (dia, diretiva, origem bloqueada, página). Sem dado pessoal: a página sai sem query e sem
-- dado de usuário (o servidor já corta). Só o servidor grava (service_role); ninguém do app lê a tabela.
-- Para decidir quando ligar o bloqueio: SELECT dir, blocked, page, sum(hits) FROM csp_reports WHERE day >= current_date - 7 GROUP BY 1,2,3 ORDER BY 4 DESC;
-- Rollback: supabase/rollbacks/csp_reports_rollback.sql

CREATE TABLE IF NOT EXISTS public.csp_reports (
    day     date   NOT NULL DEFAULT (now() AT TIME ZONE 'America/Porto_Velho')::date,
    dir     text   NOT NULL,
    blocked text   NOT NULL,
    page    text   NOT NULL,
    hits    bigint NOT NULL DEFAULT 0,
    PRIMARY KEY (day, dir, blocked, page),
    CONSTRAINT csp_reports_text_len CHECK (char_length(dir) <= 60 AND char_length(blocked) <= 120 AND char_length(page) <= 120)
);

ALTER TABLE public.csp_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.csp_reports FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_csp_report(p_dir text, p_blocked text, p_page text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    -- Só o servidor chama. Texto limitado (corte) para o banco não crescer por causa de um relatório malformado.
    INSERT INTO public.csp_reports (dir, blocked, page, hits)
    VALUES (left(coalesce(p_dir, ''), 60), left(coalesce(p_blocked, ''), 120), left(coalesce(p_page, ''), 120), 1)
    ON CONFLICT (day, dir, blocked, page) DO UPDATE SET hits = public.csp_reports.hits + 1;
END;
$$;

REVOKE ALL ON FUNCTION public.record_csp_report(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_csp_report(text, text, text) TO service_role;
