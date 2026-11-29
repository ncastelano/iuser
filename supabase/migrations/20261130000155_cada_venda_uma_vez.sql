-- 20261130000155 — cada venda conta UMA vez no placar (28/11/2026).
-- A venda é contada na LOJA (lojas.sales, 3 pontos por pedido concluído). Por isso saem do placar:
--  · produtos.sold (contaria a mesma venda de novo, por unidade);
--  · digitais.sales (o pedido digital também é um pedido da loja);
--  · produtos.stars (a estrela já conta na loja; não conta duas vezes a mesma avaliação).
-- Continuam no ranking do Outdoor, só não somam no placar do dono.
-- Rollback: supabase/rollbacks/cada_venda_uma_vez_rollback.sql
BEGIN;
UPDATE public.outdoor_rules SET rolls_up = false WHERE kind = 'produtos' AND signal IN ('sold', 'stars');
UPDATE public.outdoor_rules SET rolls_up = false WHERE kind = 'digitais' AND signal = 'sales';
SELECT public.refresh_outdoor_scores();
COMMIT;
