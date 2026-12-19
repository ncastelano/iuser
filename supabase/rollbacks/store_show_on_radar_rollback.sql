-- Desfaz 20261215000300_store_show_on_radar.sql (volta as lojas a aparecer no Radar: a coluna some)
ALTER TABLE public.stores DROP COLUMN IF EXISTS show_on_radar;
