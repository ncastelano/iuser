-- Rollback de 20261230000241: devolve as publicações das tabelas backup_*_20261230 (produtos, comentários e curtidas),
-- põe de volta a chave estrangeira das cópias e religa os gatilhos de espelho e de pontos.
begin;
-- restauração: não dispara os gatilhos de regra (dívida, pontos, espelho) enquanto devolve os dados
set local session_replication_role = replica;
insert into public.products select * from public.backup_products_publicacoes_20261230 b where not exists (select 1 from public.products p where p.id = b.id);
insert into public.comments select * from public.backup_comments_publicacoes_20261230 b where not exists (select 1 from public.comments c where c.id = b.id);
insert into public.likes select * from public.backup_likes_publicacoes_20261230 b where not exists (select 1 from public.likes l where l.id = b.id);
alter table public.flashes drop constraint if exists flashes_origin_publication_id_fkey;
alter table public.flashes add constraint flashes_origin_publication_id_fkey foreign key (origin_publication_id) references public.products(id);
CREATE TRIGGER products_points_revoke AFTER DELETE ON public.products FOR EACH ROW EXECUTE FUNCTION trg_points_product_revoke();
CREATE TRIGGER zz_products_mirror_flash AFTER INSERT OR UPDATE OF listing_type, name, description, image_url, store_id, owner_id, is_active ON public.products FOR EACH ROW EXECUTE FUNCTION _mirror_product_to_flash();
CREATE TRIGGER zz_products_mirror_flash_delete AFTER DELETE ON public.products FOR EACH ROW EXECUTE FUNCTION _mirror_product_to_flash();
CREATE TRIGGER zz_likes_mirror_flash AFTER INSERT ON public.likes FOR EACH ROW EXECUTE FUNCTION _mirror_like_to_flash();
CREATE TRIGGER zz_likes_mirror_flash_delete AFTER DELETE ON public.likes FOR EACH ROW EXECUTE FUNCTION _mirror_like_to_flash();
CREATE TRIGGER zz_comments_mirror_flash AFTER INSERT OR DELETE OR UPDATE OF content ON public.comments FOR EACH ROW EXECUTE FUNCTION _mirror_comment_to_flash();
create or replace function public._flash_copy_edit_to_product() returns trigger language plpgsql security definer set search_path to 'public' as $f$ begin return new; end $f$;
create trigger zz_flash_copy_edit after update of content on public.flashes for each row execute function public._flash_copy_edit_to_product();
commit;
