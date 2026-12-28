-- Rollback de 20261230000236: volta a política antiga (cópia não é editável) e tira o gatilho de edição.
drop trigger if exists zz_flash_copy_edit on public.flashes;
drop function if exists public._flash_copy_edit_to_product();
drop policy if exists flashes_update on public.flashes;
create policy flashes_update on public.flashes for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()) and origin_publication_id is null);
