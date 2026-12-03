-- iUser — capa do perfil com três formatos (decisão de 03/12/2026):
--   • banner: o tamanho atual (150 px);
--   • imagem: mais alta (280 px);
--   • vídeo: a mesma altura da imagem, mudo em loop (até 15 s e 30 MB; MP4 ou WebM).
-- O tipo mora em profiles.cover_kind (público). O arquivo da capa continua em profiles.banner_url.
-- Rollback: supabase/rollbacks/capa_tipos_video_rollback.sql

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS cover_kind text NOT NULL DEFAULT 'banner'
    CHECK (cover_kind IN ('imagem', 'banner', 'video'));
DO $$
DECLARE
    cover_cols text[] := ARRAY['cover_kind'];
    cols text;
BEGIN
    SELECT string_agg(quote_ident(x), ', ') INTO cols FROM unnest(cover_cols) x;
    EXECUTE format('GRANT SELECT (%s) ON public.profiles TO anon, authenticated', cols);
    EXECUTE format('GRANT UPDATE (%s) ON public.profiles TO authenticated', cols);
END $$;

-- bucket público do vídeo da capa (tamanho e tipo impostos pelo Storage)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('cover-videos', 'cover-videos', true, 31457280, ARRAY['video/mp4', 'video/webm'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = 31457280, allowed_mime_types = ARRAY['video/mp4', 'video/webm'];

-- enviar, trocar e apagar só na própria pasta (<id da pessoa>/...)
DROP POLICY IF EXISTS cover_videos_insert_own ON storage.objects;
CREATE POLICY cover_videos_insert_own ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'cover-videos' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS cover_videos_update_own ON storage.objects;
CREATE POLICY cover_videos_update_own ON storage.objects FOR UPDATE TO authenticated
    USING (bucket_id = 'cover-videos' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS cover_videos_delete_own ON storage.objects;
CREATE POLICY cover_videos_delete_own ON storage.objects FOR DELETE TO authenticated
    USING (bucket_id = 'cover-videos' AND (storage.foldername(name))[1] = auth.uid()::text);

-- tipo de envio: entra no controle de uploads (cotas, ritmo e bloqueio), como os outros
INSERT INTO public.upload_kinds (kind, label, bucket, provider, max_bytes, mime_types, enabled, owner_folder,
                                 per_hour_files, per_day_bytes, per_user_bytes, grant_minutes, cleanup_eligible)
VALUES ('cover_video', 'Vídeo da capa do perfil', 'cover-videos', 'supabase', 31457280,
        ARRAY['video/mp4', 'video/webm'], true, true, 20, 209715200, 524288000, 15, false)
ON CONFLICT (kind) DO UPDATE SET bucket = EXCLUDED.bucket, max_bytes = EXCLUDED.max_bytes, mime_types = EXCLUDED.mime_types, enabled = true;
