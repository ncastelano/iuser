-- 20261130000208_forum_release_3_0_45_missoes.sql
-- Novidade no Fórum (/forum → Novidades): missões. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.45', 'Missões no iUser',
       'Cumpra missões com o que você faz no iUser e ganhe XP na sua trilha. Veja o progresso de cada uma na tela de Missões.',
       ARRAY['Tela de Missões (no seu perfil, em Minha pontuação, ou em /missoes)',
             'Missões de Comunidade, Comerciante, Motorista, Prestador e Recrutador, com progresso e quando reiniciam',
             'Limite de 300 XP por trilha por dia nas missões que se repetem'],
       ARRAY['O XP da missão entra na trilha, sem mexer nos pontos da sua pessoa'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.45');
