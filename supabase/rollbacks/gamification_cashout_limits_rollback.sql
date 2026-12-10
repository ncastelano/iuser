-- Rollback de 20261130000263_gamification_cashout_limits.sql: remove o saque por nível e a coluna de limite diário.
-- Não toca no sistema de créditos atual. A função gamification_status volta à versão da 20261130000262 (reaplicar de lá).
BEGIN;
DROP FUNCTION IF EXISTS public.gamification_cashout(text, text);
DROP FUNCTION IF EXISTS public._gam_cashable_levels(uuid);
DROP TABLE IF EXISTS public.gamification_level_payouts;
DROP TABLE IF EXISTS public.gamification_cashouts;
ALTER TABLE public.gamification_missions DROP COLUMN IF EXISTS daily_limit;
COMMIT;
