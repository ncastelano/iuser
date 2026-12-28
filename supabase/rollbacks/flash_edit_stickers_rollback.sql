-- Rollback de 20261230000222_flash_edit_stickers.sql
REVOKE UPDATE (stickers) ON public.flashes FROM authenticated;
