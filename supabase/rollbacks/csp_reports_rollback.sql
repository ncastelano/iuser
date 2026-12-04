-- Rollback de 20261130000219_csp_reports.sql: remove a função e a tabela de relatórios da CSP.
-- Os dados contados até aqui são perdidos (são só observação, não têm efeito no app).
DROP FUNCTION IF EXISTS public.record_csp_report(text, text, text);
DROP TABLE IF EXISTS public.csp_reports;
