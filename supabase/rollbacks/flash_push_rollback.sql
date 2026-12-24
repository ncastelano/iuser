-- Desfaz 20261230000205_flash_push.sql: apaga o gatilho de aviso, as tabelas de regra e os avisos 'flash_new'.
-- A CHECK volta a aceitar só os tipos anteriores (por isso os avisos flash_new saem antes).
DROP TRIGGER IF EXISTS flashes_push_new ON public.flashes;
DROP FUNCTION IF EXISTS public.trg_flash_push();
DROP TABLE IF EXISTS public.flash_push_log;
DROP TABLE IF EXISTS public.flash_push_optout;
DELETE FROM public.profile_notifications WHERE kind = 'flash_new';
ALTER TABLE public.profile_notifications DROP CONSTRAINT IF EXISTS profile_notifications_kind_check;
-- a lista de tipos e a função trg_ping_live_push voltam à versão de 20261130000133 (rode o arquivo dela, se precisar)
