-- Rollback de 20261130000203_rewards.sql: tira o orçamento, as recompensas, os créditos promocionais e os resgates.
-- Os créditos já concedidos e as conquistas já dadas por recompensa são removidos junto (são só registros da etapa).
-- A restrição de origem das conquistas volta a aceitar só regra e admin.
DROP FUNCTION IF EXISTS public.redeem_reward(text);
DROP FUNCTION IF EXISTS public.my_rewards();
DROP FUNCTION IF EXISTS public.admin_reward_overview();
DROP FUNCTION IF EXISTS public.admin_reward_upsert(uuid, text, jsonb);
DROP FUNCTION IF EXISTS public.admin_budget_add(uuid, text, integer, text);
DROP FUNCTION IF EXISTS public.admin_redemption_status(uuid, uuid, text);
DROP FUNCTION IF EXISTS public._budget_available();
DROP FUNCTION IF EXISTS public._promo_balance(uuid);
DELETE FROM public.profile_achievements WHERE source = 'reward';
ALTER TABLE public.profile_achievements DROP CONSTRAINT IF EXISTS profile_achievements_source_check;
ALTER TABLE public.profile_achievements ADD CONSTRAINT profile_achievements_source_check CHECK (source IN ('rule', 'admin'));
DROP TABLE IF EXISTS public.reward_redemptions;
DROP TABLE IF EXISTS public.promo_credit_ledger;
DROP TABLE IF EXISTS public.rewards;
DROP TABLE IF EXISTS public.reward_budget_entries;
DROP TABLE IF EXISTS public.reward_settings;
