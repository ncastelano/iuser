-- 20261130000153 — varredura da pontuação (28/11/2026), decisões do dono:
--  1) produtos entram no placar (unidades vendidas e estrelas sobem para o dono do produto);
--  2) avaliar uma compra = 50 pontos; concluir uma compra = 100 pontos (regras ligadas);
--  3) motoristas: corrida e entrega valem 1 (antes 3 e 2), para o ranking não ser dominado por volume;
--  4) graduação só no placar (o Outdoor não muda);
--  5) multiplicador vale só no Outdoor que foi comprado (já é assim);
--  + o Outdoor de pessoas passa a usar o placar total (use_total_score = true).
-- Rollback: supabase/rollbacks/varredura_pontuacao_rollback.sql
BEGIN;
UPDATE public.outdoor_rules SET rolls_up = true WHERE kind = 'produtos' AND signal IN ('sold', 'stars');
UPDATE public.outdoor_rules SET weight = 1 WHERE kind = 'motoristas' AND signal IN ('rides', 'deliveries');
UPDATE public.point_rules SET points = 100, is_active = true WHERE event = 'purchase_completed';
UPDATE public.point_rules SET points = 50, is_active = true WHERE event = 'review_given';
UPDATE public.points_settings SET use_total_score = true, updated_at = now();
SELECT public.refresh_outdoor_scores();
COMMIT;
