-- Rollback de 20261130000244: remove as imagens das novidades.
DROP FUNCTION IF EXISTS public.admin_forum_set_images(uuid, jsonb, uuid);
DROP TABLE IF EXISTS public.forum_release_images;
