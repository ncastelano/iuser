-- Tira a marca de usado. Os produtos usados continuam à venda como produtos novos.
alter table public.products drop column if exists is_used;
