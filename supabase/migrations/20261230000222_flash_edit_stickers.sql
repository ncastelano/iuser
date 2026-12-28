-- 20261230000222_flash_edit_stickers.sql
-- Editar um flash pode trocar as figurinhas (além do texto). O gatilho flashes_stickers_refs confere cada figurinha também no UPDATE.
-- Rollback: supabase/rollbacks/flash_edit_stickers_rollback.sql
GRANT UPDATE (stickers) ON public.flashes TO authenticated;
