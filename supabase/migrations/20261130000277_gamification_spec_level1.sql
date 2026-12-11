-- Alinha o nível 1 à especificação (mesmo ajuste da 20261130000276, para quem já aplicou a 276 antes):
-- primeira compra sai do sistema; cadastro de loja passa a R$ 20,00. Idempotente.
UPDATE public.gamification_missions SET is_active = false WHERE level = 1 AND code = 'primeira_compra';
UPDATE public.gamification_missions SET value_cents = 2000 WHERE level = 1 AND code = 'cadastro_loja';
