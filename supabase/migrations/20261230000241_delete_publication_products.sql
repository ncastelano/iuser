-- 20261230000241: as publicações saem da tabela de produtos. O conteúdo fica no FLASH: cada cópia já tem texto, foto, curtidas e comentários.
-- A cópia guarda o vínculo com a publicação de origem (origin_publication_id) como referência; só sai a chave estrangeira que impedia apagar o produto.
-- 1) guarda cópia de segurança (tabelas backup_*_20261230, para desfazer)
-- 2) tira os gatilhos de espelho e de pontos que atuam sobre publicações (e a sincronização de edição, que não tem mais produto)
-- 3) solta a chave estrangeira flashes.origin_publication_id -> products
-- 4) zera as poucas referências (mensagens, cobranças, dicas) e apaga as publicações (cascata leva os dados ligados)
-- Rollback: supabase/rollbacks/delete_publication_products_rollback.sql
begin;

create table if not exists public.backup_products_publicacoes_20261230 as
  select * from public.products where listing_type = 'publication';
create table if not exists public.backup_flashes_publicacoes_20261230 as
  select id, origin_publication_id from public.flashes where origin_publication_id is not null;
create table if not exists public.backup_comments_publicacoes_20261230 as
  select c.* from public.comments c join public.products p on p.id = c.publication_id where p.listing_type = 'publication';
create table if not exists public.backup_likes_publicacoes_20261230 as
  select l.* from public.likes l join public.products p on p.id = l.publication_id where p.listing_type = 'publication';

drop trigger if exists zz_products_mirror_flash on public.products;
drop trigger if exists zz_products_mirror_flash_delete on public.products;
drop trigger if exists zz_likes_mirror_flash on public.likes;
drop trigger if exists zz_likes_mirror_flash_delete on public.likes;
drop trigger if exists zz_comments_mirror_flash on public.comments;
drop trigger if exists products_points_revoke on public.products;
drop trigger if exists zz_flash_copy_edit on public.flashes;
drop function if exists public._flash_copy_edit_to_product();

alter table public.flashes drop constraint if exists flashes_origin_publication_id_fkey;

update public.direct_messages set ref_product_id = null
 where ref_product_id in (select id from public.products where listing_type = 'publication');
update public.community_messages set ref_product_id = null
 where ref_product_id in (select id from public.products where listing_type = 'publication');
update public.store_tips set product_id = null
 where product_id in (select id from public.products where listing_type = 'publication');
update public.driver_postpaid_charges set product_id = null
 where product_id in (select id from public.products where listing_type = 'publication');
update public.flash_posts set product_id = null
 where product_id in (select id from public.products where listing_type = 'publication');

delete from public.products where listing_type = 'publication';

commit;
