-- 20261130000264_forum_release_gamification.sql
-- Novidade publicada no Fórum (/forum → Novidades): o Saldo iUser virou o sistema de níveis e missões.
-- Só DADOS (uma linha em forum_releases); reaplicável. Depende de 20261130000262 e 20261130000263.
-- Regra do dono (19/11/2026): toda mudança que a pessoa vê no app ganha uma novidade no Fórum.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.52', 'Saldo iUser: níveis e missões',
       'O saldo ganhou um jeito novo de ganhar: cada nível vale R$ 100 e se completa com as suas missões. Quando o nível fecha, você pode sacar por Pix.',
       ARRAY['Níveis de 1 a 7 na página Saldo, com o que falta em cada um',
             'Saque por Pix a cada nível completo (R$ 100)',
             'Primeira compra no iUser (R$ 5) e Avaliar corrida como missões'],
       ARRAY['Curtir, comentar, seguir, avaliar, pedir motorista e cadastros viram missões do nível',
             'Indicar um plano pago rende a venda de plano no nível de quem indicou (R$ 50 retidos)',
             'O painel do perfil mostra o saldo, o que dá para sacar e as missões do nível atual'],
       ARRAY['O cálculo antigo de créditos por ação e o pool de indicação deixaram de creditar; o que já está no saldo continua'],
       now()
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.52');
