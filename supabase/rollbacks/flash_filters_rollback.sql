-- Rollback da 20261130000163 (filtros do Flash): o Flash volta a usar só o get_flash_feed.
DROP FUNCTION IF EXISTS public.get_flash_filtered(text, integer, timestamptz, double precision, double precision);
