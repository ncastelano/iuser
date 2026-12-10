-- Rollback da 20261130000253: volta o resgate para R$ 100 e os cadastros para R$ 10.
UPDATE public.credit_settings SET cashout_min_cents = 10000, updated_at = now() WHERE id = 1;
UPDATE public.credit_earning_rules SET amount_cents = 1000 WHERE code IN ('cadastro_motorista', 'cadastro_loja');
