-- Desfaz 20261215000400_stickers.sql (apaga as figurinhas das publicações)
DROP TRIGGER IF EXISTS flashes_stickers_refs ON public.flashes;
DROP TRIGGER IF EXISTS products_stickers_refs ON public.products;
DROP FUNCTION IF EXISTS public.stickers_check_refs();
ALTER TABLE public.flashes DROP CONSTRAINT IF EXISTS flashes_stickers_valid;
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_stickers_valid;
ALTER TABLE public.flashes DROP COLUMN IF EXISTS stickers;
ALTER TABLE public.products DROP COLUMN IF EXISTS stickers;
DROP FUNCTION IF EXISTS public.stickers_refs_exist(jsonb);
DROP FUNCTION IF EXISTS public.stickers_valid(jsonb);
