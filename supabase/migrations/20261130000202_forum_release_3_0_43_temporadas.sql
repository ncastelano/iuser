-- 20261130000202_forum_release_3_0_43_temporadas.sql
-- Novidade no Fórum (/forum → Novidades): temporadas e ranking por trilha. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.43', 'Temporadas e ranking por trilha',
       'Cada temporada tem um ranking por trilha. Quem pontua mais no período aparece no topo, e o ranking começa de novo a cada temporada.',
       ARRAY['Ranking da temporada em Convidados → Pontuação, por trilha, com o top 10 e a sua posição',
             'Temporadas de 30 dias (a equipe pode mudar a duração)'],
       ARRAY['O XP, as patentes, a graduação e as conquistas continuam os mesmos entre temporadas'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.43');
