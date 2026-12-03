-- Rollback da migration 20261130000216 (galeria de capas). Não apaga os arquivos no Storage.
DROP TABLE IF EXISTS public.profile_covers;
