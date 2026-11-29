-- 20261130000152 — novidade 3.0.33 no Fórum (só DADOS; reaplicável). Buzina e multiplicadores do Outdoor.
-- Rollback: supabase/rollbacks/forum_release_3_0_33_rollback.sql
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.33', 'Buzina e multiplicadores do Outdoor',
       'Você pode dar mais destaque ao seu nome nos Outdoors e mandar um aviso para a plataforma.',
       ARRAY['Multiplicador de pontos no Outdoor: 1 dia, 1 semana ou 1 mês, pago por Pix ou cartão',
             'Buzina: aviso para a plataforma, 1 por dia (para lojas no pós-pago, R$ 15)'],
       ARRAY['O Outdoor agora soma os multiplicadores que você comprou'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.33');
