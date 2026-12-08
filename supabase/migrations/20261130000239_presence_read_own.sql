-- A pessoa lê a PRÓPRIA presença (visto por último, visibilidade, confirmação de leitura).
-- O app faz SELECT em profile_presence como usuário logado, mas o authenticated não tinha
-- nenhum privilégio na tabela (403 em todo carregamento do painel). A policy
-- "A pessoa vê a própria presença" (RLS) já limita a leitura à linha dela; a restritiva
-- de 20261130000222 cuida dos outros. Só o SELECT é liberado; escrita continua só pelas funções.
-- Rollback: supabase/rollbacks/presence_read_own_rollback.sql

GRANT SELECT ON public.profile_presence TO authenticated;
