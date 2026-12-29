-- 20261230000244_forum_release_flash_categorias.sql
-- Novidade no Fórum (3.0.79): cada categoria do Flash mostra cada coisa uma vez, e aparece "você viu tudo". Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.79', 'Flash: cada categoria mostra cada coisa uma vez',
       'No Flash, o que você já viu numa categoria não volta, nem depois de recarregar. Quando não sobra nada novo, aparece "Você viu tudo do iUser".',
       ARRAY['"Você viu tudo do iUser" quando não há mais nada novo para mostrar'],
       ARRAY['Cada categoria do Flash não repete o que você já viu (pessoas, lojas, produtos, agendas)',
             'Agendas abertas mostram também as lojas com agenda ligada',
             '"Pessoa mais próxima" e "Chegou agora" não repetem pessoas'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.79');
