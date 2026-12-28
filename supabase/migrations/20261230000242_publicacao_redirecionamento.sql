-- 20261230000242: links antigos de publicação (/<dono>/<slug>) continuam funcionando depois da remoção dos produtos.
-- Guarda, para cada publicação removida, o endereço antigo e o flash que a substitui. Leitura só pela função (nunca a tabela).
-- Rollback: supabase/rollbacks/publicacao_redirecionamento_rollback.sql
create table if not exists public.publicacao_redirecionamento (
  product_id uuid primary key,
  owner_slug text,
  slug text not null,
  flash_id uuid not null
);
alter table public.publicacao_redirecionamento enable row level security;
revoke all on public.publicacao_redirecionamento from anon, authenticated;

insert into public.publicacao_redirecionamento (product_id, owner_slug, slug, flash_id)
select b.id, coalesce(s."storeSlug", pr."profileSlug"), b.slug, f.id
  from public.backup_products_publicacoes_20261230 b
  join public.flashes f on f.origin_publication_id = b.id
  left join public.stores s on s.id = b.store_id
  left join public.profiles pr on pr.id = b.owner_id
 where b.slug is not null
on conflict (product_id) do nothing;

drop function if exists public.flash_da_publicacao(text, text);
create function public.flash_da_publicacao(p_owner text, p_slug text)
returns uuid
language sql stable security definer set search_path to 'public'
as $$
  select r.flash_id from public.publicacao_redirecionamento r
   where r.owner_slug = p_owner and r.slug = p_slug
   limit 1
$$;
revoke all on function public.flash_da_publicacao(text, text) from public;
grant execute on function public.flash_da_publicacao(text, text) to anon, authenticated;

-- Trava: não se cria mais publicação como produto (publicação é flash). Só o banco confere.
create or replace function public._no_new_publication_product() returns trigger
language plpgsql set search_path to 'public'
as $f$
begin
  if new.listing_type = 'publication' then
    raise exception 'publicações são flash: poste um flash' using errcode = '42501', hint = 'publication_is_flash';
  end if;
  return new;
end $f$;
drop trigger if exists products_no_new_publication on public.products;
create trigger products_no_new_publication before insert on public.products
  for each row execute function public._no_new_publication_product();
