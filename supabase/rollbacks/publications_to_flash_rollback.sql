-- Rollback de 20261230000228_publications_to_flash.sql.
-- Apaga SÓ as cópias de publicações em flash (as publicações originais, curtidas e comentários não são tocados),
-- desliga o espelho e devolve as guardas, políticas e regras anteriores.

-- 1) espelho ao vivo
drop trigger if exists zz_products_mirror_flash on public.products;
drop trigger if exists zz_products_mirror_flash_delete on public.products;
drop trigger if exists zz_likes_mirror_flash on public.likes;
drop trigger if exists zz_likes_mirror_flash_delete on public.likes;
drop trigger if exists zz_comments_mirror_flash on public.comments;
drop function if exists public._mirror_product_to_flash();
drop function if exists public._mirror_like_to_flash();
drop function if exists public._mirror_comment_to_flash();
drop function if exists public.publication_to_flash(uuid);

-- 2) as cópias (curtidas e comentários dos flash somem junto, por cascata)
delete from public.flashes where origin_publication_id is not null;

-- 3) regras de mídia e de escrita voltam ao que era
alter table public.flashes drop constraint if exists flash_media_path;
alter table public.flashes add constraint flash_media_path check (
  media_url is null or (media_url ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$' and media_url like (author_id::text || '/%'))
);
alter policy flashes_insert on public.flashes with check (author_id = (select auth.uid()));
alter policy flashes_update on public.flashes using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));

-- 4) moderação: sai a origem "publication"
alter table public.content_moderation drop constraint if exists content_moderation_source_check;
alter table public.content_moderation add constraint content_moderation_source_check check (source = any (array['reports'::text, 'admin'::text]));

-- 5) guardas voltam ao texto anterior (sem o desvio de cópia)
create or replace function public._activity_flash()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
BEGIN PERFORM public._activity_add('flash', NEW.id, NEW.created_at); RETURN NULL; END; $function$;

create or replace function public.gamification_on_flash_insert()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
BEGIN
    PERFORM public.grant_promo_earning(NEW.author_id, 'publicar_flash', NEW.id::text);
    RETURN NEW;
END
$function$;

-- trg_flash_push, flash_rate_limit, _credit_on_flash_like e _credit_on_flash_comment: as versões anteriores estão nas migrações
-- de origem (push: 20261230000202_flash_cycle_social.sql; limite: 20261130000000_flash.sql; créditos: 20261130000013 e 20261130000038).
-- Reaplicar o arquivo de origem de cada uma se for preciso voltar a esse texto exato.

-- 6) colunas novas (vazias depois do passo 2)
drop index if exists public.flash_comments_parent_idx;
alter table public.flash_comments drop column if exists parent_comment_id;
drop index if exists public.flashes_store_idx;
alter table public.flashes drop column if exists store_id;
drop index if exists public.flashes_origin_publication_uq;
alter table public.flashes drop column if exists origin_publication_id;
