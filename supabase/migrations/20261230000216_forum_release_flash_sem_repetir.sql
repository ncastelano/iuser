-- 20261230000216_forum_release_flash_sem_repetir.sql
-- Novidade no Fórum (/forum → Novidades): o ciclo do Flash não repete mais a mesma pessoa ou publicação
-- até ter mostrado tudo; "Acabou de entrar" não mostra o tempo. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.74', 'Flash sem repetir',
       'O Flash mostra cada pessoa e publicação uma vez por volta: só recomeça quando já viu tudo.',
       ARRAY[]::text[],
       ARRAY['Pessoa que acabou de entrar no iUser aparece sem o tempo (sem o "há X")',
             'Quem passou há pouco pode voltar, mas nada já mostrado repete antes de o ciclo recomeçar']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.74');
