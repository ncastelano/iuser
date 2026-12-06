-- 20261130000221_forum_release_3_0_46_pausar_conta.sql
-- Novidade no Fórum (/forum → Novidades): pausar a conta. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.46', 'Pausar sua conta',
       'Agora você pode pausar sua conta quando quiser. Pausada, ela some para todo mundo, e você pode voltar a qualquer hora.',
       ARRAY['Pausar conta no seu painel (seção Conta): seu perfil, lojas, produtos, serviços, publicações, flashes, comentários, avaliações, seguidores e localização deixam de aparecer para os outros',
             'Despausar conta no mesmo lugar: tudo volta como estava',
             'Enquanto estiver pausada você continua logado, mas não consegue enviar arquivos'],
       ARRAY[]::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.46');
