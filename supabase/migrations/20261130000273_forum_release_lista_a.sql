-- Novidade no Fórum: saldo iUser passa a seguir só a Lista A (níveis e missões).
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed)
SELECT '3.0.53', 'Saldo iUser: missões por nível',
       'Cada missão de dinheiro vale uma vez por nível e paga na hora. Só a venda de plano se repete.',
       ARRAY['Lista de missões por nível com o que falta em cada uma'],
       ARRAY['Cadastro de loja e de veículo pagam na hora', 'Flash e curtidas passam a ser contados', 'Saque por Pix só com a reserva coberta pelas vendas de plano'],
       ARRAY['Crédito de indicação, marcos de vendas, teto diário e fundo (regras antigas)']
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.53');
