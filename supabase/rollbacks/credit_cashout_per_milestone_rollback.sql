-- Rollback da 20261130000254: volta o saque para R$ 300 e a função que saca o saldo inteiro (ver 20261130000226).
UPDATE public.credit_settings SET cashout_min_cents = 30000, updated_at = now() WHERE id = 1;
-- Função: reaplicar request_promo_cashout de supabase/migrations/20261130000226_credit_earnings.sql.
