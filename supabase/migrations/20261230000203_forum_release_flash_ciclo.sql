-- 20261230000203_forum_release_flash_ciclo.sql
-- Novidade no Fórum (/forum → Novidades): o Flash com ciclo de conteúdo e a loja com curtir, comentar e seguir. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.65', 'Flash com ciclo de conteúdo e lojas com curtir e comentar',
       'O Flash passou a montar o feed por posições (novidades, promoções, chegou agora, publicações, desapegando, digital e o que está mais perto de você), com as regras guardadas no banco.',
       ARRAY['Loja agora tem curtir e comentar, e seguir loja é separado de seguir pessoa',
             'O Flash entra como a segunda posição do feed, com curtir e comentar']::text[],
       ARRAY['Mesmo item ou mesma pessoa não aparece de novo no ciclo',
             'Barra de baixo nas telas da v4 não cobre mais o conteúdo']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.65');
