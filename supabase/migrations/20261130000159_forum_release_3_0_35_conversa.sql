-- 20261130000159 — novidade 3.0.35 (conversa: balões brancos com borda laranja, sem legenda na visualização única,
-- configurações da conversa com confirmação de leitura). Só DADOS.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.35', 'Conversa mais clara e configurações da conversa',
       'Os balões ficaram brancos com borda laranja e o botão + tem as configurações da conversa.',
       ARRAY['Configurações da conversa no botão +: quem vê quando você esteve online, seu status e a confirmação de leitura',
             'Confirmação de leitura: desligada, você não envia nem vê os traços de visto das outras pessoas'],
       ARRAY['Balões das suas mensagens brancos com borda laranja, e os traços de entrega na mesma cor',
             'Foto ou vídeo de visualização única não mostra mais a legenda'],
       ARRAY[]::text[], now()
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.35');
