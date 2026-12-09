-- Visitante (anon) não grava diretamente em nenhuma tabela de public (08/12/2026).
-- Verificado no banco: toda política de INSERT/UPDATE/DELETE que existe exige auth.* (auth.uid/
-- auth.role/vínculo), e as tabelas sem política já são negadas pelo RLS. Ou seja, o grant de
-- escrita para anon era só defesa em profundidade que não era usada. Tirar o grant fecha o
-- caminho inteiro, mesmo que uma política futura seja escrita por engano.
-- O app grava sempre como usuário logado (authenticated) ou por função SECURITY DEFINER / service role.
-- Leitura pública (SELECT) de anon continua como estava.
-- Rollback: supabase/rollbacks/anon_no_writes_rollback.sql

REVOKE INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public FROM anon;
