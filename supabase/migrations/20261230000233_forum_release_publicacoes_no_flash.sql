-- 20261230000233_forum_release_publicacoes_no_flash.sql
-- Novidade no Fórum (/forum → Novidades): as publicações de pessoas e de lojas agora são Flash. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.77', 'Publicações agora são Flash',
       'As publicações de pessoas e de lojas agora ficam no Flash. Tocar numa publicação abre o flash, com curtidas e comentários no mesmo lugar.',
       ARRAY[]::text[],
       ARRAY['Publicações aparecem no Flash, na Social, no perfil e na página da loja, com a mesma foto e os mesmos comentários',
             'Tocar numa publicação abre o flash dela, em /flash'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.77');
