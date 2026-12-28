-- Histórias do iUser: curtidas, comentários e avisos para quem fez a postagem automática.
-- Antes a história era só um registro (iuser_stories) sem curtida nem comentário.

-- 1. Tabelas (sem acesso direto do app: tudo por função)
CREATE TABLE IF NOT EXISTS public.iuser_story_likes (
    story_id   uuid NOT NULL REFERENCES public.iuser_stories(id) ON DELETE CASCADE,
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (story_id, profile_id)
);

CREATE TABLE IF NOT EXISTS public.iuser_story_comments (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    story_id   uuid NOT NULL REFERENCES public.iuser_stories(id) ON DELETE CASCADE,
    profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content    text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 300),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS iuser_story_comments_story_idx ON public.iuser_story_comments (story_id, created_at);

ALTER TABLE public.iuser_story_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.iuser_story_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.iuser_story_likes FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.iuser_story_comments FROM PUBLIC, anon, authenticated;

-- 2. Novos tipos de aviso (a lista de tipos é um CHECK em profile_notifications)
DO $$
DECLARE d text;
BEGIN
    SELECT pg_get_constraintdef(oid) INTO d FROM pg_constraint
     WHERE conname = 'profile_notifications_kind_check' AND conrelid = 'public.profile_notifications'::regclass;
    IF d IS NOT NULL AND d NOT LIKE '%story_like%' THEN
        d := replace(d, '])))', ', ''story_like''::text, ''story_comment''::text])))');
        EXECUTE 'ALTER TABLE public.profile_notifications DROP CONSTRAINT profile_notifications_kind_check, ADD CONSTRAINT profile_notifications_kind_check ' || d;
    END IF;
END $$;

-- 3. Avisos: quem fez a história (a postagem automática) é avisado de curtida e de comentário
CREATE OR REPLACE FUNCTION public.trg_notify_story_like()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE s public.iuser_stories;
BEGIN
    SELECT * INTO s FROM public.iuser_stories WHERE id = NEW.story_id;
    IF FOUND AND s.actor_id <> NEW.profile_id THEN
        PERFORM public._notify(s.actor_id, 'story_like', NEW.profile_id, s.id,
            jsonb_build_object('title', s.text), 'story_like:' || NEW.profile_id || ':' || s.id);
    END IF;
    RETURN NEW;
END $fn$;

CREATE OR REPLACE FUNCTION public.trg_notify_story_comment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE s public.iuser_stories;
BEGIN
    SELECT * INTO s FROM public.iuser_stories WHERE id = NEW.story_id;
    IF FOUND AND s.actor_id <> NEW.profile_id THEN
        PERFORM public._notify(s.actor_id, 'story_comment', NEW.profile_id, NEW.id,
            jsonb_build_object('snippet', left(NEW.content, 140), 'title', s.text), 'story_comment:' || NEW.id);
    END IF;
    RETURN NEW;
END $fn$;

DROP TRIGGER IF EXISTS story_likes_notify ON public.iuser_story_likes;
CREATE TRIGGER story_likes_notify AFTER INSERT ON public.iuser_story_likes FOR EACH ROW EXECUTE FUNCTION public.trg_notify_story_like();
DROP TRIGGER IF EXISTS story_comments_notify ON public.iuser_story_comments;
CREATE TRIGGER story_comments_notify AFTER INSERT ON public.iuser_story_comments FOR EACH ROW EXECUTE FUNCTION public.trg_notify_story_comment();

-- 4. Funções do app
-- Curtir ou descurtir (quem está logado). Devolve a contagem e se eu curti.
CREATE OR REPLACE FUNCTION public.story_like(p_story uuid, p_liked boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE me uuid := auth.uid();
BEGIN
    IF me IS NULL THEN RAISE EXCEPTION 'login_required' USING ERRCODE = '42501'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.iuser_stories WHERE id = p_story) THEN
        RAISE EXCEPTION 'story_not_found' USING ERRCODE = 'P0002';
    END IF;
    IF p_liked THEN
        INSERT INTO public.iuser_story_likes (story_id, profile_id) VALUES (p_story, me) ON CONFLICT DO NOTHING;
    ELSE
        DELETE FROM public.iuser_story_likes WHERE story_id = p_story AND profile_id = me;
    END IF;
    RETURN jsonb_build_object(
        'likes', (SELECT count(*) FROM public.iuser_story_likes WHERE story_id = p_story),
        'comments', (SELECT count(*) FROM public.iuser_story_comments WHERE story_id = p_story),
        'liked', p_liked);
END $fn$;

-- Comentar (quem está logado). Devolve o id do comentário.
CREATE OR REPLACE FUNCTION public.story_comment(p_story uuid, p_text text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $fn$
DECLARE me uuid := auth.uid(); v_id uuid;
BEGIN
    IF me IS NULL THEN RAISE EXCEPTION 'login_required' USING ERRCODE = '42501'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.iuser_stories WHERE id = p_story) THEN
        RAISE EXCEPTION 'story_not_found' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.iuser_story_comments (story_id, profile_id, content)
    VALUES (p_story, me, btrim(p_text)) RETURNING id INTO v_id;
    RETURN v_id;
END $fn$;

-- Curtidas, comentários e se eu curti, de várias histórias de uma vez (uma consulta por tela)
CREATE OR REPLACE FUNCTION public.get_story_social(p_stories uuid[])
RETURNS TABLE (story_id uuid, likes bigint, comments bigint, liked boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
    SELECT s.id,
           (SELECT count(*) FROM public.iuser_story_likes l WHERE l.story_id = s.id),
           (SELECT count(*) FROM public.iuser_story_comments c WHERE c.story_id = s.id),
           EXISTS (SELECT 1 FROM public.iuser_story_likes l WHERE l.story_id = s.id AND l.profile_id = auth.uid())
      FROM public.iuser_stories s
     WHERE s.id = ANY (p_stories);
$fn$;

-- Os comentários de uma história, do mais antigo ao mais novo (só nome, @ e foto)
CREATE OR REPLACE FUNCTION public.get_story_comments(p_story uuid)
RETURNS TABLE (id uuid, content text, created_at timestamptz, author_name text, author_slug text, author_avatar text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $fn$
    SELECT c.id, c.content, c.created_at, p.name, p."profileSlug", p.avatar_url
      FROM public.iuser_story_comments c
      JOIN public.profiles p ON p.id = c.profile_id
     WHERE c.story_id = p_story
     ORDER BY c.created_at ASC
     LIMIT 200;
$fn$;

REVOKE ALL ON FUNCTION public.story_like(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.story_comment(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_story_social(uuid[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_story_comments(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.story_like(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.story_comment(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_story_social(uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_story_comments(uuid) TO authenticated;
