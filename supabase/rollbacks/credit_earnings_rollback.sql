-- Rollback de 20261130000226_credit_earnings.sql (só LOCAL/STAGING: apaga os créditos e saques pendentes)
DROP FUNCTION IF EXISTS public.resolve_promo_cashout(uuid, text, uuid, text);
DROP FUNCTION IF EXISTS public.request_promo_cashout(text, text);
DROP FUNCTION IF EXISTS public.get_my_promo_credit();
DROP FUNCTION IF EXISTS public.grant_promo_earning(uuid, text, text);
DROP TABLE IF EXISTS public.promo_cashouts;
DROP TABLE IF EXISTS public.credit_earning_rules;
DROP TABLE IF EXISTS public.credit_settings;
