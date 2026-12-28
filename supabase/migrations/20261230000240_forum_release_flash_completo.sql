-- 20261230000240_forum_release_flash_completo.sql
-- Novidade no Fórum (3.0.78): publicações viram Flash por completo. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.78', 'Flash completo: publicações, vistos e edição',
       'As publicações agora são só Flash. Os vistos mostram o flash, quem postou pode editar o próprio flash e as telas antigas de publicação saíram.',
       ARRAY['Quem postou uma publicação pode editar o texto dela pelo Flash (o texto volta para a publicação)'],
       ARRAY['Os vistos mostram publicações como flash, com o link para o flash',
             'Links antigos de publicação abrem o flash dela',
             'Painel da loja e do perfil: "Postar um flash" no lugar do gerenciador antigo de publicações',
             'A busca geral não mostra mais publicações: elas aparecem como flash'],
       ARRAY['Telas antigas de publicação (lista e página de detalhe)'],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.78');
