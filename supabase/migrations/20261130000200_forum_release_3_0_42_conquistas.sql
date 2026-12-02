-- 20261130000200_forum_release_3_0_42_conquistas.sql
-- Novidade no Fórum (/forum → Novidades): medalhas, títulos e placas. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.42', 'Medalhas, títulos e placas',
       'Suas conquistas agora aparecem no seu perfil: medalhas por primeiras atividades, títulos por patente e placas de reconhecimento.',
       ARRAY['Conquistas no perfil: medalhas (primeira compra, primeira venda, primeira corrida...), títulos e placas',
             'Você escolhe o título que aparece no seu perfil',
             'Placas físicas são entregues pela equipe do iUser'],
       ARRAY['Conquistas são permanentes: se uma compra for estornada, a medalha continua'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.42');
