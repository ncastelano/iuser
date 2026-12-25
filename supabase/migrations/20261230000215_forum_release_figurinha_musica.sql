-- 20261230000215_forum_release_figurinha_musica.sql
-- Novidade no Fórum (/forum → Novidades): figurinha de música no flash e menção/música direto na câmera. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.73', 'Música e menção na câmera do flash',
       'Agora dá para pôr uma música no flash e marcar alguém direto na câmera, antes de tirar a foto.',
       ARRAY['Figurinha de música: escolha uma música ou álbum digital da loja e ela aparece no flash',
             'Menção e música na própria câmera, sem voltar para a tela de figurinhas']::text[],
       ARRAY['O flash mostra o local como figurinha, junto com as outras']::text[],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.73');
