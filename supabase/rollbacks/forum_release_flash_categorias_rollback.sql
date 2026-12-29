-- Rollback de 20261230000244: tira a novidade 3.0.79 (só dados).
DELETE FROM public.forum_releases WHERE version = '3.0.79';
