-- 20261230000212_forum_release_painel_perfil.sql
-- Novidade no Fórum (/forum → Novidades): o painel do perfil da v4 mostra todos os seus atalhos
-- (horário, serviços, publicações, bordas e localização) como cartões, inclusive em Editar informações. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.71', 'Painel do perfil com tudo à vista',
       'Serviços, publicações, horário, bordas e localização agora aparecem como cartões no painel do perfil, e não escondidos dentro de Editar informações.',
       ARRAY['Cartões de Meus serviços, Minhas publicações e Horário de atendimento no painel do perfil',
             'Bordas da foto e Localização e visibilidade no painel do perfil']::text[],
       ARRAY['Editar informações usa os mesmos cartões de atalho do painel']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.71');
