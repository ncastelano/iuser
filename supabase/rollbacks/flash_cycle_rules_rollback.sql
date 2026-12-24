-- Desfaz as regras do ciclo do Flash: remove só o que a migration 20261230000200 criou.
drop function if exists public.get_flash_cycle_config();
drop table if exists public.flash_cycle_slots;
drop table if exists public.flash_cycle_settings;
