-- Rollback de 20261130000240: volta o e-mail literal nas funções e apaga a tabela de donos.
DO $$
DECLARE r record; def text; new_def text;
BEGIN
    FOR r IN
        SELECT p.oid, p.proname FROM pg_proc p
        WHERE p.pronamespace = 'public'::regnamespace
          AND p.prosrc LIKE '%_is_platform_owner_email(%'
          AND p.proname <> '_is_platform_owner_email'
    LOOP
        def := pg_get_functiondef(r.oid);
        new_def := regexp_replace(def,
            'public\._is_platform_owner_email\((lower\(u\.email\)|u\.email|v_email)\)',
            '\1 = ''ncastelano@gmail.com''', 'g');
        EXECUTE new_def;
    END LOOP;
END $$;
DROP FUNCTION IF EXISTS public.is_platform_owner(uuid);
DROP FUNCTION IF EXISTS public._is_platform_owner_email(text);
DROP TABLE IF EXISTS public.platform_owners;
