-- 20261130000255_referral_50_fund_20.sql
-- Proposta do dono (10/12/2026): R$ 100 por plano pago. R$ 50 para quem indicou, R$ 20 para o fundo de missões.
-- Comissão de 50% em todos os níveis (a escada de graduação deixa de mudar o percentual do plano).
-- Fundo: 40% da receita líquida (R$ 50) = R$ 20. Rollback: supabase/rollbacks/referral_50_fund_20_rollback.sql
UPDATE public.network_levels SET commission_prepaid_bp = 5000, commission_postpaid_bp = 5000;
UPDATE public.credit_settings SET fund_percent_bp = 4000, updated_at = now() WHERE id = 1;
