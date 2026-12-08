-- Rollback de 20261130000245: tira a novidade 3.0.50 do Fórum.
DELETE FROM public.forum_releases WHERE version = '3.0.50';
