-- Rollback da migration 20261130000215 (capa com tipos e vídeo).
begin;
DELETE FROM public.upload_kinds WHERE kind = 'cover_video';
DROP POLICY IF EXISTS cover_videos_insert_own ON storage.objects;
DROP POLICY IF EXISTS cover_videos_update_own ON storage.objects;
DROP POLICY IF EXISTS cover_videos_delete_own ON storage.objects;
-- O bucket 'cover-videos' e seus arquivos NÃO são apagados por SQL (o Storage protege): remova pela API/painel, se necessário.
REVOKE UPDATE (cover_kind) ON public.profiles FROM authenticated;
REVOKE SELECT (cover_kind) ON public.profiles FROM anon, authenticated;
ALTER TABLE public.profiles DROP COLUMN IF EXISTS cover_kind;
commit;
