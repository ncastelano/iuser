-- 20261219000800_forum_release_v3061.sql
-- Novidade no Fórum (/forum → Novidades): compra de digital pago, adicionais e serviços na versão nova. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.61', 'Comprar e agendar direto na versão nova',
       'Digital pago, produto com adicionais e serviços agora se compram na versão nova, sem trocar de tela.',
       ARRAY['Digital pago entra na sacola da versão nova e fecha com Pix',
             'Produto com adicionais abre a escolha de adicionais antes de entrar na sacola',
             'Serviço da loja abre o agendamento na própria página; serviço de pessoa abre a conversa para combinar']::text[],
       ARRAY['Na página do produto, o botão mostra a ação certa: Comprar, Pegar grátis, Agendar ou Combinar']::text[],
       ARRAY['Botão "Contratar" que levava para a versão antiga']::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.61');
