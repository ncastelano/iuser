-- 20261222000300_profile_visits_privacy.sql
-- Fecha a leitura aberta de profile_visits. Antes, duas políticas permissivas deixavam qualquer pessoa
-- (até sem login) ler as visitas de todos os perfis:
--   · "Permitir leitura de visitas" → USING (true)
--   · "Visitante ve suas proprias visitas" → também liberava toda linha com anonymous_id preenchido
-- Depois: o dono do perfil lê as visitas do próprio perfil (política "Dono ve todas as visitas") e cada
-- pessoa logada lê só as visitas que ela mesma fez (viewer_id = auth.uid()). Anônimo não lê nada.
-- A gravação continua por record_profile_visit (SECURITY DEFINER), que não depende dessas políticas.

DROP POLICY IF EXISTS "Permitir leitura de visitas" ON public.profile_visits;
DROP POLICY IF EXISTS "Visitante ve suas proprias visitas" ON public.profile_visits;

CREATE POLICY "Visitante ve suas proprias visitas" ON public.profile_visits
    FOR SELECT TO authenticated
    USING (viewer_id = auth.uid());
