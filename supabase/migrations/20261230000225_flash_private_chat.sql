-- Flash: o dono escolhe, em cada flash, se o chat privado fica aberto (cadeado verde) ou fechado (vermelho).
-- Rollback: supabase/rollbacks/flash_private_chat_rollback.sql
alter table public.flashes add column if not exists private_chat boolean not null default true;
grant update (private_chat) on public.flashes to authenticated;
