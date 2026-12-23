-- 20261222000400_forum_release_v3063.sql
-- Novidade no Fórum (/forum → Novidades): produtos sem serviços, ícone de loja com banner amarelo e
-- privacidade de quem visitou o perfil. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.63', 'Produtos só com produtos e lojas com banner',
       'A lista de produtos não mostra mais serviços, as lojas sem foto ganharam um ícone com banner amarelo e quem visitou seu perfil fica só com você.',
       ARRAY['Lojas sem foto em Lojas para conhecer ganharam um ícone com banner amarelo, do tamanho do toldo']::text[],
       ARRAY['Produtos que você pode gostar mostra só produtos (físicos e digitais), sem serviços',
             'Quem visitou seu perfil: só você e quem visitou veem as próprias visitas']::text[],
       ARRAY['Serviços misturados na lista de produtos']::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.63');
