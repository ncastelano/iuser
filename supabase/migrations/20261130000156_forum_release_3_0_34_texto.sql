-- 20261130000156 — corrige o texto da novidade 3.0.34 (cada venda conta uma vez, na loja). Só DADOS.
UPDATE public.forum_releases SET added = ARRAY['Comprar dá 100 pontos e avaliar uma compra dá 50 pontos',
                                               'Graduação aparece no placar do perfil',
                                               'Cada venda conta uma vez no placar, na loja'],
                                 summary = 'O placar ficou mais justo e o Outdoor de pessoas passou a usar o placar total.'
 WHERE version = '3.0.34';
