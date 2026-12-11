-- Regra definida pelo dono: cada missão de dinheiro paga UMA vez por nível, com valor único.
-- Só a venda de plano pode se repetir (já é tratada à parte). Esta migração desfaz os limites
-- diários da 20261130000278 e volta a checagem "uma vez por nível" para todas as missões de dinheiro.
UPDATE public.gamification_missions SET daily_limit = NULL WHERE kind = 'money';

DO $$
DECLARE
    d text;
    antes text := 'IF v_m.daily_limit IS NULL AND EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN';
    depois text := 'IF EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN';
BEGIN
    d := pg_get_functiondef('public.gamification_award(uuid,text,text)'::regprocedure);
    IF position(antes IN d) = 0 THEN
        RETURN; -- já aplicada (ou a função mudou de forma)
    END IF;
    EXECUTE replace(d, antes, depois);
END $$;

-- Corrige a novidade publicada na 20261130000278, que dizia o contrário.
DELETE FROM public.forum_releases WHERE version = '3.0.54';
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed)
SELECT '3.0.56', 'Cada missão paga uma vez por nível',
       'Cada missão de dinheiro vale uma vez por nível, com valor único. Só a venda de plano se repete.',
       ARRAY['Comentário em publicação e em perfil conta para a missão Comentário'],
       ARRAY['Compartilhar, curtir publicação e avaliar serviço passam a contar nas missões de nível'],
       ARRAY['Limites diários das missões (a regra é uma vez por nível)']
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.56');
