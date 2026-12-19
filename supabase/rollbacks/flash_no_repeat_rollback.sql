-- Rollback de 20261218000200 (flash sem repetir): remove as funções e a tabela de "já visto". O app volta ao feed de sempre.
DROP FUNCTION IF EXISTS public.get_flash_unseen(text, integer, timestamptz, double precision, double precision);
DROP FUNCTION IF EXISTS public.mark_flash_seen(jsonb);
DROP TABLE IF EXISTS public.flash_seen;
