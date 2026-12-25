-- 20261230000208_forum_release_visitas.sql
-- Novidade no Fórum (/forum → Novidades): o mapa de visitas no painel da loja e do perfil. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.67', 'Quem visitou: loja, perfil, produto e flash',
       'O painel da loja e o do perfil agora mostram quem passou pelo seu conteúdo e de onde veio cada visita.',
       ARRAY['Quem visitou no painel da loja: visitas, de onde chegaram (flash, catálogo, link direto, busca) e quem colocou na sacola',
             'Produtos com as visitas por origem e as vezes que foram para a sacola',
             'No painel do perfil, a seção Produtos, flash e sacola junta o que é seu']::text[],
       ARRAY['Visitas ao flash contam para a loja ou o perfil de quem postou',
             'Ver um produto pelo catálogo ou pelo flash fica registrado com a origem']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.67');
