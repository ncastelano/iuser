-- Rollback da migration 20261130000223 (blocos do perfil).
begin;
REVOKE UPDATE (profile_blocks) ON public.profiles FROM authenticated;
REVOKE SELECT (profile_blocks) ON public.profiles FROM anon, authenticated;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_profile_blocks_object;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS profile_blocks;
commit;
