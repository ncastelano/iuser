-- 20261130000194_forum_release_3_0_40_patentes.sql
-- Novidade no Fórum (/forum → Novidades): iUser Conquistas, etapa 3 (patentes por trilha). Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.40', 'Patentes em cada trilha',
       'Cada trilha agora tem patentes: Bronze, Prata, Ouro, Platina e Diamante, conforme o XP de cada uma.',
       ARRAY['Patente por trilha em "Suas trilhas": você vê em que patente está e quanto falta para a próxima',
             'Algumas bordas podem ser resgatadas só com uma patente de trilha'],
       ARRAY['Na trilha Recrutador a patente é a sua graduação'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.40');
