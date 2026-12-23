-- 20261219000700_forum_release_v3060.sql
-- Novidade no Fórum (/forum → Novidades): a versão nova da home e das telas de compra e pedido. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.60', 'Compra, pedidos e músicas na versão nova',
       'As telas novas ganharam a sacola e os pedidos em andamento na faixa de cima, a compra direto da página do produto e os itens grátis.',
       ARRAY['Faixa de cima: a sacola (itens e total) e cada pedido em andamento, com a etapa, o progresso e o resumo "+N pedidos"',
             'Produto grátis (digital): "Pegar grátis" entra na sua biblioteca e abre a sala, sem sair da versão nova',
             'Player de música em todas as telas: a faixa que está tocando continua ao trocar de página']::text[],
       ARRAY['Os pedidos aparecem uma vez só: a faixa de cima mostra os detalhes e a ilha mostra a corrida e as mensagens']::text[],
       ARRAY['Pedidos repetidos entre a ilha e a faixa de cima']::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.60');
