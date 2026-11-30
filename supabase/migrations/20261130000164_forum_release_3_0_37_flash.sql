-- 20261130000164 — novidade 3.0.37 (filtros do Flash). Só DADOS.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.37', 'Flash com filtros',
       'Cada parte do Social virou um filtro do Flash, e cada flash leva você ao que a pessoa faz.',
       ARRAY['Filtros no Flash: Para você, Seguindo, Me seguem, Perto de mim, Novos por aqui, Em alta, Serviços, Lojas e Publicações',
             '"Perto de mim" mostra os flashes com lugar marcado perto de você, com a distância (nunca o endereço)',
             'Botões no flash: Contratar (quem oferece serviço), Ver loja e Chamar (motorista)',
             '"Enviar": manda o flash para alguém numa conversa em um toque',
             '"No Flash" em cada seção do Social abre o Flash já filtrado',
             'Cartão Flash na home, logo abaixo do Social: mostra flashes de verdade e atalhos para os filtros',
             'Ao descer o Flash, o feed passa sozinho de um filtro para o próximo',
             'Os cartões da home têm o mesmo ícone laranja do iUser (Comprar, Pedir motorista, Ver ao redor, Canal do Motorista, Social e Buscar imóvel)'],
       ARRAY['O filtro escolhido fica no endereço (dá para compartilhar) e o aparelho lembra o último'],
       ARRAY['As abas fixas do Flash (Para você, Seguindo, Publicações), que viraram filtros'],
       now()
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.37');
