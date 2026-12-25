-- 20261230000210_forum_release_status_visitas.sql
-- Novidade no Fórum (/forum → Novidades): status da corrida em tempo real na barra, origem das visitas
-- pela busca, radar e social. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.69', 'Status da corrida ao vivo e visitas por radar e social',
       'A corrida e o pedido aparecem em tempo real ao lado do sininho, e o mapa de visitas também mostra quando a pessoa chegou pelo radar ou pelo social.',
       ARRAY['O card de corrida na tela inicial e no pedido de motorista mostra o status em tempo real, na cor do status',
             'Botão Abrir o mapa para ver o trajeto da corrida']::text[],
       ARRAY['Na tela de pedir motorista a faixa não repete a corrida nem a sacola',
             'Quem visitou mostra a origem radar, social e busca nas visitas a lojas, perfis e produtos']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.69');
