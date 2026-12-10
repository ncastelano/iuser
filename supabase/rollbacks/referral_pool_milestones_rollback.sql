-- Rollback da 20261130000256: volta o saque de crédito (saldo inteiro), a comissão de 50%, o fundo de 20% e sem pendências.
BEGIN;
DROP FUNCTION IF EXISTS public.get_my_milestones();
DROP TRIGGER IF EXISTS orders_first_purchase_grant ON public.orders;
DROP TRIGGER IF EXISTS promo_credit_release_pool ON public.promo_credit_ledger;
DROP TRIGGER IF EXISTS commissions_referral_pool ON public.commissions;
DROP FUNCTION IF EXISTS public._first_purchase_grant();
DROP FUNCTION IF EXISTS public._referral_pool_on_credit();
DROP FUNCTION IF EXISTS public._referral_pool_on_commission();
DROP TABLE IF EXISTS public.referral_pool;
DROP FUNCTION IF EXISTS public._milestone_required(integer);
UPDATE public.network_levels SET commission_prepaid_bp = CASE name WHEN 'Bronze' THEN 2500 WHEN 'Prata' THEN 3000 WHEN 'Ouro' THEN 3500 WHEN 'Platina' THEN 4000 WHEN 'Diamante' THEN 4500 ELSE commission_prepaid_bp END, commission_postpaid_bp = CASE name WHEN 'Bronze' THEN 2500 WHEN 'Prata' THEN 3000 WHEN 'Ouro' THEN 3500 WHEN 'Platina' THEN 4000 WHEN 'Diamante' THEN 4500 ELSE commission_postpaid_bp END;
UPDATE public.credit_settings SET fund_percent_bp = 2000, referral_pool_cents = 0, updated_at = now() WHERE id = 1;
UPDATE public.credit_earning_rules SET amount_cents = 1 WHERE code IN ('seguir_pessoa', 'curtir_flash', 'comentar_flash');
UPDATE public.credit_earning_rules SET amount_cents = 5 WHERE code = 'avaliar_compra';
DELETE FROM public.credit_earning_rules WHERE code = 'primeira_compra';
ALTER TABLE public.credit_earning_rules DROP COLUMN IF EXISTS gate;
ALTER TABLE public.promo_cashouts DROP COLUMN IF EXISTS from_promo_cents, DROP COLUMN IF EXISTS from_comm_cents;
-- request_promo_cashout e resolve_promo_cashout: reaplicar as versões de 20261130000226 e 20261130000251 (sem a divisão).
COMMIT;
