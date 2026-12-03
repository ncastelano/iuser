-- Rollback da migration 20261130000214 (Anuncie sua entrada). Apaga a fila e as funções.
begin;
DROP FUNCTION IF EXISTS public.announcement_wait_seconds(uuid);
DROP FUNCTION IF EXISTS public.finish_announcement(uuid, integer, integer);
DROP FUNCTION IF EXISTS public.claim_next_announcement();
DROP TABLE IF EXISTS public.signup_announcements;
commit;
