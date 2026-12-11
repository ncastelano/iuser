-- Volta a regra de uma vez por nível para todas as missões de dinheiro e tira os limites diários.
UPDATE public.gamification_missions SET daily_limit = NULL WHERE kind = 'money';
DO $$
DECLARE
    d text;
    antes text := 'IF v_m.daily_limit IS NULL AND EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN';
    depois text := 'IF EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN';
BEGIN
    d := pg_get_functiondef('public.gamification_award(uuid,text,text)'::regprocedure);
    IF position(antes IN d) = 0 THEN
        RAISE EXCEPTION 'trecho de gamification_award não encontrado';
    END IF;
    EXECUTE replace(d, antes, depois);
END $$;
-- Volta a regra de uma vez por nível e tira a novidade 3.0.54.
DELETE FROM public.forum_releases WHERE version = '3.0.54';
