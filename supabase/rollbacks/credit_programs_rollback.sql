-- Rollback de 20261130000228_credit_programs.sql
-- Desliga as regras novas, religa as antigas e tira o teto mensal (valor muito alto = sem teto).
-- Para voltar a versão EXATA das funções (grant_promo_earning, _credit_customer_activity, credit_earnings_tick),
-- reaplique as definições de 20261130000226 e 20261130000227 — este script não as recria.
UPDATE public.credit_earning_rules SET is_active = false, updated_at = now()
 WHERE code IN ('cliente_trazido', 'pessoa_indicada', 'motorista_indicado', 'servico_indicado',
                'loja_indicada', 'loja_primeira_venda', 'marco_vendas_10', 'marco_vendas_50', 'marco_vendas_100');
UPDATE public.credit_earning_rules SET is_active = true, updated_at = now()
 WHERE code IN ('cliente_novo_ativacao', 'cliente_novo_retencao');
UPDATE public.credit_settings SET monthly_cap_cents = 100000000 WHERE id = 1;
DROP FUNCTION IF EXISTS public.admin_credit_save_cap(uuid, integer);
DROP FUNCTION IF EXISTS public._pessoa_comprou_ou_correu(uuid);
DROP FUNCTION IF EXISTS public._cadastro_pessoa_completo(uuid);
DROP FUNCTION IF EXISTS public._pessoa_missoes(uuid);
DROP FUNCTION IF EXISTS public._motorista_aprovado(uuid);
