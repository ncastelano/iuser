-- Rollback de 20261230000240: remove a novidade 3.0.78 (só dados).
DELETE FROM public.forum_releases WHERE version = '3.0.78';
