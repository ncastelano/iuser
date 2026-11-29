-- 20261130000154 — novidade 3.0.34 no Fórum (só DADOS; reaplicável). Pontuação revisada.
-- Rollback: supabase/rollbacks/forum_release_3_0_34_rollback.sql
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.34', 'Pontuação revisada',
       'O placar ficou mais completo e o Outdoor de pessoas passou a usar o placar total.',
       ARRAY['Produtos vendidos e estrelas dos produtos entram no placar',
             'Comprar dá 100 pontos e avaliar uma compra dá 50 pontos',
             'Graduação aparece no placar do perfil'],
       ARRAY['O Outdoor de pessoas usa o placar total, como em "Minha pontuação"',
             'Corrida e entrega de motorista valem menos pontos, para o ranking ficar mais equilibrado'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.34');
