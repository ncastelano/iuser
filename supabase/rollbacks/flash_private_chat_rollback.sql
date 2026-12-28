-- Desfaz 20261230000225: tira a escolha de chat privado por flash.
revoke update (private_chat) on public.flashes from authenticated;
alter table public.flashes drop column if exists private_chat;
