-- Rollback da 20261130000232 (programa de crédito sustentável).
-- Desfaz os VALORES e remove as tabelas/funções NOVAS. As duas funções que já existiam
-- (record_referral_commission e grant_promo_earning) voltam para as versões anteriores reaplicando as
-- migrations: supabase/migrations/20261029000000_graduation_levels_and_commissions.sql (record_referral_commission)
-- e 20261130000231_credit_limits.sql (grant_promo_earning). Enquanto isso não for feito, com o fundo em 0% e
-- sem regra recorrente o comportamento já é o de antes (o fundo não credita nada).
begin;

-- Comissões de volta (só afeta pagamentos novos)
UPDATE public.network_levels AS nl
   SET commission_prepaid_bp = v.bp, commission_postpaid_bp = v.bp, updated_at = now()
  FROM (VALUES ('bronze', 4000), ('prata', 5500), ('ouro', 6000), ('platina', 6500), ('diamante', 7000))
       AS v(name, bp)
 WHERE lower(btrim(nl.name)) = v.name;

-- Teto mensal de volta para R$ 300 e fundo desligado
UPDATE public.credit_settings SET monthly_cap_cents = 30000, fund_percent_bp = 0, updated_at = now() WHERE id = 1;
ALTER TABLE public.credit_settings DROP CONSTRAINT IF EXISTS credit_settings_monthly_cap_cents_check;
ALTER TABLE public.credit_settings ADD CONSTRAINT credit_settings_monthly_cap_cents_check CHECK (monthly_cap_cents >= 1000);

ALTER TABLE public.credit_settings DROP COLUMN IF EXISTS fund_percent_bp;
ALTER TABLE public.credit_earning_rules DROP COLUMN IF EXISTS recurring;

-- Funções novas
DROP FUNCTION IF EXISTS public.admin_fund_overview(text);
DROP FUNCTION IF EXISTS public.admin_credit_save_fund(uuid, integer);
DROP FUNCTION IF EXISTS public._fund_from_plan_revenue(uuid, text, bigint, bigint, text);

DROP TABLE IF EXISTS public.plan_revenue_ledger;

-- Novidade do Fórum criada por esta migração (dados)
DELETE FROM public.forum_releases WHERE version = '3.0.49';

commit;
