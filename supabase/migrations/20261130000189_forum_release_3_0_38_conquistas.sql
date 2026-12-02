-- 20261130000189_forum_release_3_0_38_conquistas.sql
-- Novidade no Fórum (/forum → Novidades): iUser Conquistas, etapa 1 (pontos justos e uma conta por aparelho). Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.38', 'Pontos mais justos e uma conta por aparelho',
       'Primeiro passo do iUser Conquistas: os pontos agora só valem por atividade real, e cada aparelho cria uma conta.',
       ARRAY['Cada aparelho pode criar uma conta no iUser: se já existe uma conta criada no aparelho, entre nela',
             'O convite conta pontos quando a pessoa convidada faz a 1ª compra, corrida ou serviço com outra pessoa'],
       ARRAY['Se uma compra é estornada, uma avaliação ou publicação é apagada (ou ocultada pela moderação) ou você deixa de seguir alguém, os pontos daquilo saem',
             'O "dia" dos pontos agora segue o horário de Porto Velho, igual às missões das lojas'],
       ARRAY['Pontos por convite no momento do cadastro (agora contam só com atividade real)'],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.38');
