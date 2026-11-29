-- 20261130000161 — novidade 3.0.36 (Outdoor com todos os itens, pacotes de pontos no lugar dos multiplicadores, vendas pesam mais). Só DADOS.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.36', 'Outdoor com todo mundo, pacotes de pontos e perfil em blocos',
       'Cada Outdoor mostra os 20 primeiros e um "Ver mais" com todos. Agora dá para comprar pontos que nunca vencem.',
       ARRAY['"Ver mais" em todo Outdoor: a lista completa, com todos os itens da plataforma',
             'Pacotes de pontos (Bronze, Prata, Ouro e Diamante), por Pix ou cartão: os pontos somam e nunca vencem',
             'Quem compra pontos para o item de outra pessoa também ganha os pontos no próprio perfil',
             'Perfil em blocos: cada coisa que a pessoa faz ganha um botão e um bloco (Motorista, Agenda com os dias da semana, Serviços)',
             'Capa no perfil: qualquer pessoa pode pôr uma foto de fundo no alto do perfil',
             'Valor opcional nos serviços do perfil: vazio continua "a combinar"'],
       ARRAY['Vendas e clientes novos valem mais pontos no Outdoor',
             'Menu de quem ainda não tem conta: além de Criar conta, agora mostra Criar minha loja e Ser motorista (cria a conta e já segue para o próximo passo)',
             'A lista completa do Outdoor tem o cabeçalho com o voltar fixo até o topo',
             'Criar conta com novo visual, mais curto: ao tocar em "Criar minha conta" a página vai até o que falta preencher e mostra o que fazer',
             'O link "Acompanhe minha corrida" é pessoal: só dá para mandar numa conversa, nunca no Social, nas publicações ou nas comunidades',
             'Apagar a própria publicação direto na página dela (botão da lixeira, com confirmação)'],
       ARRAY['Multiplicadores de pontos (os já comprados valem até o fim do período)',
             'Tipo de perfil (Pessoal, Serviços, Agendamentos, Motorista): o perfil mostra sozinho o que a pessoa faz'],
       now()
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.36');
