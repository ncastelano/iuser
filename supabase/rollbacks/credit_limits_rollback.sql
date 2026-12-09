-- Rollback de 20261130000231_credit_limits.sql. Para a versão exata de grant_promo_earning (228), reaplique-a.
DROP FUNCTION IF EXISTS public.admin_credit_save_limits(uuid, integer, jsonb);
ALTER TABLE public.credit_earning_rules DROP COLUMN IF EXISTS minutes_estimate, DROP COLUMN IF EXISTS monthly_limit, DROP COLUMN IF EXISTS daily_limit;
ALTER TABLE public.credit_settings DROP COLUMN IF EXISTS daily_cap_cents;
