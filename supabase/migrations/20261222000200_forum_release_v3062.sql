-- 20261222000200_forum_release_v3062.sql
-- Novidade no Fórum (/forum → Novidades): avisos mais úteis, quem visitou o perfil e a home reorganizada. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.62', 'Avisos que levam a quem fez a ação',
       'Os avisos agora mostram quem entrou pelo seu convite ou visitou seu perfil, e você pode apagá-los.',
       ARRAY['Apagar um aviso pelo botão de lixeira',
             'Aviso de visita abre a lista de quem visitou seu perfil, com a visita destacada',
             'Aviso de cadastro pelo convite abre o perfil de quem entrou',
             'Quem visitou seu perfil: lista com data e hora, no painel do perfil']::text[],
       ARRAY['Página de Avisos reorganizada, com as pessoas que fizeram cada ação',
             'Home: Serviços que você pode gostar agora vem antes de Imóveis para alugar']::text[],
       ARRAY['Avisos sem como agir: agora todo aviso leva a quem fez a ação']::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.62');
