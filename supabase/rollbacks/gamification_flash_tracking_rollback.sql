-- Desfaz a contagem de flash pelo motor de gamificação (migration 20261130000266).
DROP TRIGGER IF EXISTS gamification_flash_insert ON public.flashes;
DROP FUNCTION IF EXISTS public.gamification_on_flash_insert();
DELETE FROM public.gamification_rule_map WHERE rule_code = 'publicar_flash';
