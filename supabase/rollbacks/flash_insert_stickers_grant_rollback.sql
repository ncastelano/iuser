-- Desfaz 20261230000209: tira o INSERT da coluna stickers e a novidade 3.0.68.
REVOKE INSERT (stickers) ON public.flashes FROM authenticated;
DELETE FROM public.forum_releases WHERE version = '3.0.68';
