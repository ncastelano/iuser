-- 20261130000253_credit_redeem_300.sql
-- Decisão do dono (10/12/2026): o resgate (saque por Pix) só a partir de R$ 300, para que quem resgata tenha vendido planos.
-- Cadastro do veículo e da loja passam a R$ 5 cada (caixa de 5% das vendas, ver o plano de crédito).
-- Só valores de configuração: nenhuma função muda. Rollback: supabase/rollbacks/credit_redeem_300_rollback.sql
UPDATE public.credit_settings SET cashout_min_cents = 30000, updated_at = now() WHERE id = 1;
UPDATE public.credit_earning_rules SET amount_cents = 500 WHERE code IN ('cadastro_motorista', 'cadastro_loja');
-- Pendências de cadastro já criadas passam a valer o novo valor (só as que ainda não foram lançadas).
UPDATE public.promo_credit_pending p SET amount_cents = r.amount_cents FROM public.credit_earning_rules r WHERE p.rule_code = r.code AND p.status = 'pending' AND r.code IN ('cadastro_motorista', 'cadastro_loja');
