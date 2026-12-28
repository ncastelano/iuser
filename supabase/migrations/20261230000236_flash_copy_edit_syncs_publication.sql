-- Quem postou a publicação (a dona da loja ou a pessoa) pode EDITAR a cópia no Flash; o texto volta para a publicação.
-- A origem da cópia não muda pelo app (sem permissão de UPDATE nessa coluna); o gatilho confere o dono antes de gravar.
-- Rollback: supabase/rollbacks/flash_copy_edit_syncs_publication_rollback.sql
drop policy if exists flashes_update on public.flashes;
create policy flashes_update on public.flashes for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));

create or replace function public._flash_copy_edit_to_product() returns trigger
language plpgsql security definer set search_path to 'public'
as $f$
begin
  -- depth > 1: a alteração veio do próprio espelho (produto -> flash); não repete
  if new.origin_publication_id is null or pg_trigger_depth() > 1 then return new; end if;
  if new.content is not distinct from old.content then return new; end if;
  if not exists (
    select 1 from public.products p left join public.stores s on s.id = p.store_id
     where p.id = new.origin_publication_id and (p.owner_id = new.author_id or s.owner_id = new.author_id)
  ) then
    raise exception 'sem permissão para editar esta publicação' using errcode = '42501';
  end if;
  update public.products p
     set name = left(coalesce(nullif(btrim(split_part(new.content, E'\n', 1)), ''), 'Publicação'), 60),
         description = nullif(btrim(substr(new.content, length(split_part(new.content, E'\n', 1)) + 2)), '')
   where p.id = new.origin_publication_id;
  return new;
end $f$;

drop trigger if exists zz_flash_copy_edit on public.flashes;
create trigger zz_flash_copy_edit after update of content on public.flashes
  for each row execute function public._flash_copy_edit_to_product();
