-- Volta o nível 1 aos valores anteriores (cadastro de loja R$ 10,00 e primeira compra ativa).
UPDATE public.gamification_missions SET value_cents = 1000 WHERE level = 1 AND code = 'cadastro_loja';
UPDATE public.gamification_missions SET is_active = true WHERE level = 1 AND code = 'primeira_compra';
