-- Rollback da 20261130000233 (portão das missões de crédito). Volta o grant_promo_earning da 20261130000232
-- reaplicando essa migração (CREATE OR REPLACE), e remove o portão.
begin;
DROP FUNCTION IF EXISTS public.get_credit_gate();
DROP FUNCTION IF EXISTS public.admin_set_asaas_balance(bigint);
DROP FUNCTION IF EXISTS public._credit_gate();
ALTER TABLE public.credit_settings
    DROP COLUMN IF EXISTS asaas_balance_at,
    DROP COLUMN IF EXISTS asaas_balance_cents,
    DROP COLUMN IF EXISTS missions_min_paid_plans;
commit;
