-- 20261130000248_forum_release_auto_announce.sql
-- Novidade publicada no Fórum (/forum → Novidades): a publicação agora avisa TODO MUNDO (push) e tira as imagens sozinha
-- (captura do antes/depois). Só DADOS (uma linha em forum_releases); reaplicável.
-- Regra do dono (08/12/2026): toda atualização do Fórum manda push para todos; o antes/depois sai de captura automática.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.51', 'Avisos de atualização para todos',
       'Cada atualização do iUser agora chega como aviso na barra do seu aparelho, e as novidades mostram o antes e o depois do que mudou.',
       ARRAY['Aviso de atualização: toda novidade publicada avisa todo mundo que tem notificação ligada',
             'Imagens das novidades com o antes e o depois do que mudou (gerado automaticamente)'],
       ARRAY['Publicar uma novidade no Admin já manda o aviso; a caixa "Avisar todo mundo" pode ser desmarcada numa publicação específica',
             'Sobra de envio de um aviso grande é terminada automaticamente, sem precisar apertar o botão de novo'],
       ARRAY[]::text[],
       now()
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.51');
