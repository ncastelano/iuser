-- 20261130000197_forum_release_3_0_41_graduacao.sql
-- Novidade no Fórum (/forum → Novidades): a graduação passa a subir pelo XP da trilha Recrutador. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.41', 'Graduação pelo XP do Recrutador',
       'A sua graduação agora sobe pelo XP da trilha Recrutador, e a Platina entrou entre Ouro e Diamante.',
       ARRAY['Nível Platina, com 65% de comissão, entre Ouro e Diamante',
             'Em Convidados → Graduação você vê o XP do Recrutador e quanto falta para o próximo nível'],
       ARRAY['A graduação sobe por XP: cada indicado ativo que faz uma atividade real dá 200 XP para você',
             'Quem já chegou a um nível continua nele'],
       ARRAY['A graduação por número de indicados (quem já está no nível continua nele)'],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.41');
