-- Rollback da migration 20261130000220_account_pause.sql (pausar conta).
-- Antes de rodar: contas PAUSADAS pela pessoa continuam com is_active = false (somem do app). Para devolver a visibilidade
-- delas, rode o UPDATE do bloco 1 e depois o rollback.

-- 1) devolve a visibilidade das contas que estão pausadas pela pessoa (paused_at preenchido)
UPDATE public.profiles SET is_active = true, paused_at = NULL WHERE paused_at IS NOT NULL AND is_active = false;

-- 2a) tira a regra de conteúdo do dono (lojas, produtos, flashes)
DROP POLICY IF EXISTS stores_account_live ON public.stores;
DROP POLICY IF EXISTS products_account_live ON public.products;
DROP POLICY IF EXISTS flashes_account_live ON public.flashes;

-- 2) volta a leitura pública como era
DROP POLICY IF EXISTS profiles_select_public_columns ON public.profiles;
CREATE POLICY profiles_select_public_columns ON public.profiles FOR SELECT TO anon, authenticated USING (true);

-- 3) remove a função e a coluna
DROP FUNCTION IF EXISTS public.set_account_paused(boolean);
ALTER TABLE public.profiles DROP COLUMN IF EXISTS paused_at;
