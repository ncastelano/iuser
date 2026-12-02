-- 20261130000192_forum_release_3_0_39_trilhas.sql
-- Novidade no Fórum (/forum → Novidades): iUser Conquistas, etapa 2 (trilhas e XP por trilha). Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.39', 'Suas trilhas no iUser',
       'Agora o que você faz no iUser sobe trilhas diferentes: Comunidade, Comerciante, Motorista, Prestador e Recrutador.',
       ARRAY['Em Convidados → Pontuação aparece "Suas trilhas", com o XP de cada uma e o XP geral',
             'Vender na sua loja, concluir corridas e entregas, concluir serviços e fazer corridas como passageiro agora dão XP na trilha certa'],
       ARRAY['"Como ganhar mais" mostra as ações separadas por trilha'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.39');
