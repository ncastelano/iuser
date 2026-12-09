-- Rollback de 20261130000243: remove a função de edição do teto mensal de indicação.
DROP FUNCTION IF EXISTS public.admin_credit_save_referral_cap(uuid, integer);
