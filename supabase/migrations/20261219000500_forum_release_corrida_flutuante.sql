-- 20261219000500_forum_release_corrida_flutuante.sql
-- Novidade no Fórum (/forum → Novidades): a corrida vira um botão flutuante. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.58', 'A corrida fica sempre à vista',
       'O acompanhamento da corrida saiu da barra de baixo e virou um botão flutuante, que aparece em todas as telas.',
       ARRAY['Botão flutuante da corrida: arraste para o canto que preferir, ele lembra onde ficou']::text[],
       ARRAY['Toque na corrida leva à tela de pedir motorista, onde ela acompanha',
             'A tela de pedir motorista mostra a barra de baixo e tem o botão para voltar à página inicial',
             'O botão da corrida é transparente e do tamanho do ícone'],
       ARRAY['A coluna "Corrida" da barra de baixo']::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.58');
