-- 20261130000204_forum_release_3_0_44_recompensas.sql
-- Novidade no Fórum (/forum → Novidades): recompensas e crédito promocional. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.44', 'Recompensas por participar',
       'Agora você pode resgatar recompensas com o que faz no iUser: crédito promocional e brindes.',
       ARRAY['Recompensas em Convidados → Pontuação: resgate direto, sem fila',
             'Crédito promocional para usar no iUser (não é dinheiro: não sai nem se transfere)',
             'Brindes físicos (camiseta e outros), entregues pela equipe'],
       ARRAY['Cada recompensa tem limite de uma por pessoa e estoque quando houver'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.44');
