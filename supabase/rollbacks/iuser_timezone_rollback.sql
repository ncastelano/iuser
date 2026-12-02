-- Rollback de 20261130000186_iuser_timezone.sql (aplique DEPOIS do rollback da 20261130000187, que usa _iuser_day_start).
DO $$
DECLARE r record; v_def text;
BEGIN
    FOR r IN
        SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proname IN ('_avatar_border_block_reason', 'track_link_visit', 'trg_notify_profile_view')
          AND p.prosrc LIKE '%public._iuser_tz()%'
    LOOP
        v_def := replace(pg_get_functiondef(r.oid), 'public._iuser_tz()', '''America/Sao_Paulo''');
        EXECUTE v_def;
    END LOOP;
END $$;

DROP FUNCTION IF EXISTS public._iuser_day_start(timestamptz);
DROP FUNCTION IF EXISTS public._iuser_tz();
