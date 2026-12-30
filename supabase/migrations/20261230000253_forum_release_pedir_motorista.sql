-- 20261230000253_forum_release_pedir_motorista.sql
-- Novidade no Fórum (3.0.81): pedir motorista com preço fechado. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.81', 'Pedir motorista com preço fechado',
       'Agora você vê os carros por perto e o valor de cada um antes de pedir. Escolheu, ele é chamado na hora e tem 1 minuto para aceitar.',
       ARRAY['Lista de carros por perto com valor, nota, corridas e em quanto tempo cada um chega',
             'Se o motorista não puder ou não responder, você escolhe outro ou aumenta o valor',
             'O motorista decide se mostra o rosto ao passageiro antes de aceitar']::text[],
       ARRAY['O valor combinado, a forma de pagamento e o Pix do motorista aparecem durante a corrida',
             'Marcar no mapa ficou mais fácil: a marca fica parada e você move o mapa',
             'O motorista cadastra o Pix junto com o veículo: quem paga por Pix sempre tem a chave para pagar']::text[],
       ARRAY['Não é mais preciso esperar motoristas se candidatarem']::text[],
       now()
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.81');
