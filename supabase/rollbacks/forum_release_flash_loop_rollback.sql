-- Rollback da 20261230000248: tira a novidade 3.0.80 do Fórum.
DELETE FROM public.forum_releases WHERE version = '3.0.80';
