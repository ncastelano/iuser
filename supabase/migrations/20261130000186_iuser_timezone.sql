-- iUser Conquistas, etapa 1 — FUSO HORÁRIO ÚNICO
--
-- O "dia" do iUser (limite diário de pontos, data das bordas, visitas do dia) era calculado em America/Sao_Paulo em umas funções
-- e em America/Porto_Velho em outras (missões da loja, horário das lojas). Porto Velho fica 1 hora atrás de São Paulo, então
-- entre 23h e meia-noite de Porto Velho o limite diário de pontos já tinha "virado o dia" e as missões não.
-- Agora o fuso do iUser mora numa função só, public._iuser_tz() = America/Porto_Velho, e as funções que usavam São Paulo passam
-- a usar o mesmo fuso. _award_points é reescrita na migration seguinte (20261130000187) já com _iuser_tz().
-- NÃO muda: _community_today (cada comunidade tem o fuso da própria cidade, de propósito).
-- Rollback: supabase/rollbacks/iuser_timezone_rollback.sql

CREATE OR REPLACE FUNCTION public._iuser_tz()
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 'America/Porto_Velho'::text $$;

COMMENT ON FUNCTION public._iuser_tz() IS 'Fuso horário oficial do iUser (o "dia" de pontos, missões, bordas e visitas).';

-- Começo do dia de hoje no fuso do iUser, como timestamptz (para comparar com created_at).
CREATE OR REPLACE FUNCTION public._iuser_day_start(p_at timestamptz DEFAULT now())
RETURNS timestamptz
LANGUAGE sql
STABLE
AS $$ SELECT date_trunc('day', p_at AT TIME ZONE public._iuser_tz()) AT TIME ZONE public._iuser_tz() $$;

-- Troca o fuso fixo de São Paulo pelo do iUser nas funções que calculam o "dia" do app (reescreve a função inteira a partir da
-- definição atual do banco, só trocando o texto do fuso).
DO $$
DECLARE r record; v_def text;
BEGIN
    FOR r IN
        SELECT p.oid, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname IN ('_avatar_border_block_reason', 'track_link_visit', 'trg_notify_profile_view')
          AND p.prosrc LIKE '%America/Sao_Paulo%'
    LOOP
        v_def := replace(pg_get_functiondef(r.oid), '''America/Sao_Paulo''', 'public._iuser_tz()');
        EXECUTE v_def;
    END LOOP;
END $$;

REVOKE ALL ON FUNCTION public._iuser_day_start(timestamptz) FROM PUBLIC, anon, authenticated;
