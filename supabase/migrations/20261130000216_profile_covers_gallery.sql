-- iUser — galeria de capas do perfil (decisão de 03/12/2026): cada capa enviada fica salva
-- para a pessoa poder reusar depois (imagem, banner ou vídeo). Só o dono lê, grava e apaga as próprias.
-- Rollback: supabase/rollbacks/profile_covers_gallery_rollback.sql

CREATE TABLE IF NOT EXISTS public.profile_covers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('imagem', 'banner', 'video')),
    bucket text NOT NULL CHECK (bucket IN ('backgrounds', 'cover-videos')),
    path text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT profile_covers_kind_bucket CHECK (
        (kind = 'video' AND bucket = 'cover-videos') OR (kind <> 'video' AND bucket = 'backgrounds')
    )
);
CREATE INDEX IF NOT EXISTS profile_covers_owner_idx ON public.profile_covers (profile_id, kind, created_at DESC);

ALTER TABLE public.profile_covers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profile_covers_owner_select ON public.profile_covers;
CREATE POLICY profile_covers_owner_select ON public.profile_covers FOR SELECT TO authenticated
    USING (profile_id = auth.uid());

DROP POLICY IF EXISTS profile_covers_owner_insert ON public.profile_covers;
CREATE POLICY profile_covers_owner_insert ON public.profile_covers FOR INSERT TO authenticated
    WITH CHECK (profile_id = auth.uid() AND left(path, 36) = auth.uid()::text);

DROP POLICY IF EXISTS profile_covers_owner_delete ON public.profile_covers;
CREATE POLICY profile_covers_owner_delete ON public.profile_covers FOR DELETE TO authenticated
    USING (profile_id = auth.uid());

REVOKE ALL ON public.profile_covers FROM PUBLIC, anon;
GRANT SELECT, INSERT, DELETE ON public.profile_covers TO authenticated;
