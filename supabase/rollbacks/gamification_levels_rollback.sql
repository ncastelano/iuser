-- Rollback de 20261130000260_gamification_levels.sql: remove SOMENTE as tabelas e funções novas da gamificação.
-- Não toca no sistema de créditos atual (credit_*, promo_*, referral_*).
BEGIN;
DROP FUNCTION IF EXISTS public.gamification_status();
DROP FUNCTION IF EXISTS public.gamification_award(uuid, text, text);
DROP FUNCTION IF EXISTS public._gam_current_level(uuid);
DROP FUNCTION IF EXISTS public._gam_money(uuid, integer);
DROP TABLE IF EXISTS public.gamification_ledger;
DROP TABLE IF EXISTS public.gamification_missions;
DROP TABLE IF EXISTS public.gamification_levels;
COMMIT;
