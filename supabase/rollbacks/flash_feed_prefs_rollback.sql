-- Desfaz 20261230000223: tira as preferências do Flash e a coluna de visibilidade dos produtos.
-- Depois, reaplicar as definições anteriores de get_flash_cycle_config e get_flash_cycle_items.
revoke update (flash_visible) on public.products from authenticated;
alter table public.products drop column if exists flash_visible;
drop table if exists public.flash_feed_prefs;
