-- Atividades repetitivas pagam a cada vez, até o limite diário (especificação: "atividades
-- repetitivas precisam de limites diários"). Missões sem limite diário (cadastros) continuam
-- pagando uma vez por nível. O teto de R$ 100,00 por nível continua valendo.
UPDATE public.gamification_missions
SET daily_limit = CASE code
    WHEN 'curtida' THEN 20
    WHEN 'comentario' THEN 10
    WHEN 'flash' THEN 3
    WHEN 'pedir_motorista' THEN 10
    WHEN 'compartilhar_publicacao' THEN 5
    WHEN 'avaliar_loja_servico' THEN 5
    WHEN 'avaliar_corrida' THEN 5
    WHEN 'seguir_loja' THEN 10
  END
WHERE kind = 'money'
  AND code IN ('curtida', 'comentario', 'flash', 'pedir_motorista', 'compartilhar_publicacao',
               'avaliar_loja_servico', 'avaliar_corrida', 'seguir_loja');

DO $$
DECLARE
    d text;
    antes text := 'IF EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN';
    depois text := 'IF v_m.daily_limit IS NULL AND EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN';
BEGIN
    d := pg_get_functiondef('public.gamification_award(uuid,text,text)'::regprocedure);
    IF position(depois IN d) > 0 THEN
        RETURN; -- já aplicada
    END IF;
    IF position(antes IN d) = 0 THEN
        RAISE EXCEPTION 'trecho de gamification_award não encontrado';
    END IF;
    EXECUTE replace(d, antes, depois);
END $$;

-- Novidade no Fórum (regra do projeto: toda mudança visível ganha uma).
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed)
SELECT '3.0.54', 'Missões que se repetem',
       'Comentar, curtir, publicar flash, pedir motorista e as demais atividades do dia pagam a cada vez, até o limite diário de cada uma.',
       ARRAY['Limite diário em cada atividade repetida (ex.: 10 comentários por dia)'],
       ARRAY['Atividade já feita aparece com o número de vezes, e segue disponível', 'Cadastro de loja passa a R$ 20,00 no nível 1; primeira compra sai do sistema'],
       ARRAY['Regra de uma vez por nível para atividades que se repetem']
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.54');
