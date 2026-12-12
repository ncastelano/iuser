-- 20261130000285_forum_release_pedidos_motorista.sql
-- Novidade no Fórum (/forum → Novidades): cards de corrida e Pedidos agora no mesmo desenho. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.1.0', 'Pedidos de corrida mais claros',
       'Os cards de corrida ficaram iguais em todo lugar: na home, em Pedidos agora e na aba Solicitações.',
       ARRAY['Pedidos agora na home usa o mesmo card de Corridas e entregas: mapa com a rota, tipo da corrida, valor, R$ por km e R$ por hora',
             'Tipo da corrida (pessoa, animal ou objeto) aparece como selo no canto do card',
             'R$ por hora aparece ao lado do valor, no card aberto e no minimizado'],
       ARRAY['Trajeto em km mostra partida, parada (se houver) e chegada, com o total',
             'Cards de corrida na home ficam verdes quando algo acontece'],
       ARRAY['A linha separada de R$ por hora embaixo do valor'],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.1.0');
