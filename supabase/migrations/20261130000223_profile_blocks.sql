-- iUser — BLOCOS DO PERFIL ligados ou desligados pelo dono (decisão de 03/12/2026).
-- Acabou o "tipo" do perfil: cada coisa que a pessoa faz vira um bloco, e o dono liga ou desliga cada um
-- no próprio perfil (como o botão de ativar o chat). Chaves em profiles.profile_blocks (público):
--   motorista, servicos, loja. Chave ausente = ligado. A agenda continua em profiles.allow_scheduling.
-- O campo profile_type segue no banco só como histórico (ninguém mais lê).
-- Rollback: supabase/rollbacks/profile_blocks_rollback.sql

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS profile_blocks jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_profile_blocks_object;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_profile_blocks_object CHECK (jsonb_typeof(profile_blocks) = 'object');

DO $$
DECLARE
    block_cols text[] := ARRAY['profile_blocks'];
    cols text;
BEGIN
    SELECT string_agg(quote_ident(x), ', ') INTO cols FROM unnest(block_cols) x;
    EXECUTE format('GRANT SELECT (%s) ON public.profiles TO anon, authenticated', cols);
    EXECUTE format('GRANT UPDATE (%s) ON public.profiles TO authenticated', cols);
END $$;

-- Novidade no Fórum (/forum → Novidades): blocos do perfil. Só DADOS; reaplicável.
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed, released_at)
SELECT '3.0.47', 'Blocos do perfil',
       'O perfil não tem mais tipo. Cada coisa que você faz vira um bloco, e você liga ou desliga cada um direto na sua página.',
       ARRAY['Botões no seu perfil para ligar ou desligar cada bloco: Motorista, Serviços e Lojas',
             'Agenda continua no botão Agenda ativa, como antes'],
       ARRAY['Escolher o tipo do perfil saiu: não precisa mais decidir nada no cadastro ou no painel'],
       ARRAY[]::text[],
       now() + interval '1 second'
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.47');
