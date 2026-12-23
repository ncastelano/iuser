-- 20261219000300_forum_release_historias.sql
-- Novidade no Fórum (/forum → Novidades): o Flash agora conta a história do iUser. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.57', 'O Flash conta a história do iUser',
       'Entradas, lojas novas, produtos, serviços, publicações, veículos, vendas e serviços feitos viram histórias no Flash.',
       ARRAY['Histórias no Flash: uma a cada 5 flashes, com a cor do tipo e quem fez',
             'Botão "Contar que entrei" no seu perfil (cada toque publica uma história)',
             'Agendamento numa loja que deixa os agendamentos públicos vira história',
             'Quando alguém agenda com você, você decide: mostrar, tirar do público ou decidir depois',
             'Quem publicou a história pode escondê-la de todos ou apagá-la'],
       ARRAY['Perguntas de agendamento aparecem no topo do Flash, para responder sem sair da tela'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.57');
