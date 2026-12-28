-- Rollback de 20261230000242: remove a ligação de links antigos de publicação.
drop function if exists public.flash_da_publicacao(text, text);
drop table if exists public.publicacao_redirecionamento;
drop trigger if exists products_no_new_publication on public.products;
drop function if exists public._no_new_publication_product();
