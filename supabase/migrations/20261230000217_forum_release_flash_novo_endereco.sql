-- 20261230000217_forum_release_flash_novo_endereco.sql
-- Novidade no Fórum (/forum → Novidades): o Flash novo passa a ser o endereço /flash (antes /homepage/flash). Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.75', 'Flash no endereço /flash',
       'O Flash novo agora está em /flash. O endereço antigo continua funcionando e leva para o mesmo lugar.',
       ARRAY[]::text[],
       ARRAY['O Flash abre sem a barra de modos da casca, com o feed em tela cheia',
             'Postar um flash pela câmera também fica em /flash']::text[],
       ARRAY['Filtros antigos do feed (Para você, Seguindo, Perto de mim) saíram do Flash']::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.75');
