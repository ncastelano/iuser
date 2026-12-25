-- 20261230000211_forum_release_modos_local.sql
-- Novidade no Fórum (/forum → Novidades): a home ficou mais direta, o Outdoor de pessoas
-- passou para logo abaixo do Flash e o local de cada modo mora no menu de modos. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.70', 'Local de cada modo no menu de modos',
       'O local deixou o topo da home: agora cada modo (pessoa, loja e motorista) tem o seu, no menu de modos.',
       ARRAY['No menu de modos, cada loja mostra o endereço dela, com toque para trocar',
             'Pessoas em destaque (Outdoor iUser) logo abaixo do bloco Flash']::text[],
       ARRAY['A home começa direto pela busca, sem o aviso de local no alto']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.70');
