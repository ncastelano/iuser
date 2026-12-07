-- Novidade no Fórum (/forum → Novidades): botão "Baixar o app" no menu de modos e home com esqueleto na volta. Só DADOS; reaplicável.
-- Rollback: supabase/rollbacks/forum_release_baixar_app_rollback.sql

INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.48', 'Baixar o app',
       'Agora dá para instalar o iUser no seu aparelho direto do menu de modos.',
       ARRAY['Cartão "Baixar o app" no menu de modos (Eu): no Android, o instalador do navegador; no iPhone e iPad, o passo a passo'],
       ARRAY['Na home, os cartões aparecem como esqueleto por um instante ao voltar de Comprar, acompanhando a busca'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.48');
