-- 20261222000600_forum_release_v3064.sql
-- Novidade no Fórum (/forum → Novidades): o Movimento do Flash (o que está acontecendo no iUser). Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.64', 'Movimento: o que está acontecendo no iUser',
       'O Flash ganhou o Movimento: uma lista com quem entrou, publicações e produtos ou serviços novos, sem repetir nada.',
       ARRAY['Movimento no Flash: quem entrou no iUser, publicações de pessoas e de lojas, produtos e serviços novos',
             'Loja que adicionou vários itens seguidos aparece num resumo ("adicionou 3 itens")']::text[],
       ARRAY['Nada aparece repetido nas últimas 10 coisas da lista']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.64');
