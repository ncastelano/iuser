-- Publicações (de pessoas e de lojas) passam a ter uma CÓPIA em flash, com comentários, curtidas e respostas.
-- Nada é apagado: as publicações continuam em products/likes/comments até a etapa final (que ainda não existe).
-- A cópia é mantida ao vivo (criar, editar, curtir, comentar, responder, tirar do ar).
-- Cópia NÃO dá ponto, aviso, crédito nem conta no limite de envio: a publicação original já fez isso.
-- Rollback: supabase/rollbacks/publications_to_flash_rollback.sql

-- 1) Colunas novas
alter table public.flashes add column if not exists store_id uuid references public.stores(id) on delete set null;
alter table public.flashes add column if not exists origin_publication_id uuid references public.products(id) on delete set null;
create unique index if not exists flashes_origin_publication_uq on public.flashes (origin_publication_id) where origin_publication_id is not null;
create index if not exists flashes_store_idx on public.flashes (store_id) where store_id is not null;
alter table public.flash_comments add column if not exists parent_comment_id uuid references public.flash_comments(id) on delete cascade;
create index if not exists flash_comments_parent_idx on public.flash_comments (parent_comment_id) where parent_comment_id is not null;

-- Mídia da cópia: a foto da publicação fica no bucket de produtos e o flash guarda 'product-images:<arquivo>'.
-- Só vale com vínculo de publicação, e o usuário comum não consegue criar nem mudar esse vínculo (políticas abaixo).
alter table public.flashes drop constraint if exists flash_media_path;
alter table public.flashes add constraint flash_media_path check (
  media_url is null
  or (media_url ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$' and media_url like (author_id::text || '/%'))
  or (origin_publication_id is not null and media_url ~ '^product-images:[A-Za-z0-9._-]{1,200}$')
);
alter policy flashes_insert on public.flashes with check (author_id = (select auth.uid()) and origin_publication_id is null);
alter policy flashes_update on public.flashes using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()) and origin_publication_id is null);

-- a moderação aceita também "publication": o flash escondido porque a publicação saiu do ar (sem apagar nada)
alter table public.content_moderation drop constraint if exists content_moderation_source_check;
alter table public.content_moderation add constraint content_moderation_source_check check (source = any (array['reports'::text, 'admin'::text, 'publication'::text]));

-- 2) Guardas: a cópia não gera ponto, aviso, crédito nem limite de envio
create or replace function public._activity_flash()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
BEGIN
    IF NEW.origin_publication_id IS NOT NULL THEN RETURN NULL; END IF;
    PERFORM public._activity_add('flash', NEW.id, NEW.created_at); RETURN NULL;
END; $function$;

create or replace function public.gamification_on_flash_insert()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
BEGIN
    IF NEW.origin_publication_id IS NOT NULL THEN RETURN NEW; END IF;
    PERFORM public.grant_promo_earning(NEW.author_id, 'publicar_flash', NEW.id::text);
    RETURN NEW;
END
$function$;

create or replace function public.trg_flash_push()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
DECLARE
    autor record;
    texto text;
BEGIN
    IF NEW.author_id IS NULL OR NEW.origin_publication_id IS NOT NULL THEN RETURN NEW; END IF;
    -- 1 aviso por autor a cada hora
    INSERT INTO public.flash_push_log (author_id, last_sent_at) VALUES (NEW.author_id, now())
    ON CONFLICT (author_id) DO UPDATE SET last_sent_at = now()
        WHERE public.flash_push_log.last_sent_at < now() - interval '1 hour';
    IF NOT FOUND THEN RETURN NEW; END IF;

    SELECT p.name, p."profileSlug" INTO autor FROM public.profiles p WHERE p.id = NEW.author_id;
    texto := coalesce(autor.name, 'Alguém') || ': ' || left(coalesce(NULLIF(btrim(NEW.content), ''), 'publicou um flash'), 80);

    INSERT INTO public.profile_notifications (profile_id, kind, actor_id, ref_id, meta, dedupe_key)
    SELECT p.id, 'flash_new', NEW.author_id, NEW.id,
           jsonb_build_object('title', 'Novo flash no iUser', 'text', texto, 'path', '/flash?de=' || NEW.id::text),
           'flash:' || NEW.id::text
    FROM public.profiles p
    WHERE p.id <> NEW.author_id
      AND coalesce(p.is_active, true) AND coalesce(p.is_blocked, false) = false
      AND NOT EXISTS (SELECT 1 FROM public.flash_push_optout o WHERE o.profile_id = p.id)
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END; $function$;

create or replace function public.flash_rate_limit()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
BEGIN
    IF TG_TABLE_NAME = 'flashes' THEN
        IF NEW.origin_publication_id IS NOT NULL THEN RETURN NEW; END IF;
        IF (SELECT count(*) FROM public.flashes WHERE author_id = NEW.author_id AND created_at > now() - interval '1 hour') >= 20 THEN
            RAISE EXCEPTION 'Você postou muitos flashes agora há pouco. Espere um pouco para postar de novo.' USING ERRCODE = '53400';
        END IF;
    ELSE
        IF EXISTS (SELECT 1 FROM public.flashes f WHERE f.id = NEW.flash_id AND f.origin_publication_id IS NOT NULL) THEN RETURN NEW; END IF;
        IF (SELECT count(*) FROM public.flash_comments WHERE author_id = NEW.author_id AND created_at > now() - interval '1 hour') >= 120 THEN
            RAISE EXCEPTION 'Você comentou muito agora há pouco. Espere um pouco.' USING ERRCODE = '53400';
        END IF;
    END IF;
    RETURN NEW;
END $function$;

create or replace function public._credit_on_flash_like()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
BEGIN
    IF EXISTS (SELECT 1 FROM public.flashes f WHERE f.id = NEW.flash_id AND f.origin_publication_id IS NOT NULL) THEN RETURN NEW; END IF;
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM public.flashes f WHERE f.id = NEW.flash_id AND f.author_id = NEW.profile_id) THEN
            PERFORM public.grant_promo_earning(NEW.profile_id, 'curtir_flash', NEW.flash_id::text);
        END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    RETURN NEW;
END $function$;

create or replace function public._credit_on_flash_comment()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
BEGIN
    IF EXISTS (SELECT 1 FROM public.flashes f WHERE f.id = NEW.flash_id AND f.origin_publication_id IS NOT NULL) THEN RETURN NEW; END IF;
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM public.flashes f WHERE f.id = NEW.flash_id AND f.author_id = NEW.author_id) THEN
            PERFORM public.grant_promo_earning(NEW.author_id, 'comentar_flash', NEW.id::text);
        END IF;
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
    RETURN NEW;
END $function$;

-- 3) Copiar UMA publicação para flash (idempotente: a mesma publicação sempre vira o mesmo flash)
create or replace function public.publication_to_flash(p_product uuid)
returns uuid
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_author uuid;
  v_content text;
  v_flash uuid;
begin
  select p.id, p.name, p.description, p.image_url, p.store_id, p.owner_id, p.created_at, p.is_active, s.owner_id as store_owner
    into r
    from public.products p
    left join public.stores s on s.id = p.store_id
   where p.id = p_product and p.listing_type = 'publication';
  if not found then return null; end if;

  v_author := coalesce(r.store_owner, r.owner_id);
  if v_author is null then return null; end if;

  v_content := left(btrim(concat_ws(E'\n', nullif(btrim(r.name), ''), nullif(btrim(r.description), ''))), 2000);

  insert into public.flashes (author_id, content, media_url, media_type, store_id, origin_publication_id, created_at)
  values (
    v_author,
    coalesce(v_content, ''),
    case when r.image_url is null then null else 'product-images:' || r.image_url end,
    case when r.image_url is null then null else 'image' end,
    r.store_id,
    r.id,
    r.created_at
  )
  on conflict (origin_publication_id) where origin_publication_id is not null
  do update set author_id = excluded.author_id,
                content = excluded.content,
                media_url = excluded.media_url,
                media_type = excluded.media_type,
                store_id = excluded.store_id
  returning id into v_flash;

  -- publicação fora do ar = flash escondido (não apaga); no ar de novo = volta
  if r.is_active is distinct from true then
    insert into public.content_moderation (target_type, target_id, status, source, restore_active)
    select 'flash', v_flash, 'hidden', 'publication', false
     where not exists (select 1 from public.content_moderation m where m.target_type = 'flash' and m.target_id = v_flash);
  else
    delete from public.content_moderation where target_type = 'flash' and target_id = v_flash and source = 'publication';
  end if;

  return v_flash;
end $$;
revoke all on function public.publication_to_flash(uuid) from public, anon, authenticated;

-- 4) Espelho ao vivo. Erro no espelho NUNCA impede a ação original (publicar, curtir, comentar).
create or replace function public._mirror_product_to_flash()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
begin
  begin
    if TG_OP = 'DELETE' then
      if OLD.listing_type = 'publication' then
        insert into public.content_moderation (target_type, target_id, status, source, restore_active)
        select 'flash', f.id, 'hidden', 'publication', false
          from public.flashes f
         where f.origin_publication_id = OLD.id
           and not exists (select 1 from public.content_moderation m where m.target_type = 'flash' and m.target_id = f.id);
      end if;
      return OLD;
    end if;
    if NEW.listing_type = 'publication' then
      perform public.publication_to_flash(NEW.id);
    end if;
  exception when others then
    raise warning 'espelho publicacao->flash: %', sqlerrm;
  end;
  return NEW;
end $$;
drop trigger if exists zz_products_mirror_flash on public.products;
create trigger zz_products_mirror_flash after insert or update of listing_type, name, description, image_url, store_id, owner_id, is_active on public.products
  for each row execute function public._mirror_product_to_flash();
drop trigger if exists zz_products_mirror_flash_delete on public.products;
create trigger zz_products_mirror_flash_delete after delete on public.products
  for each row execute function public._mirror_product_to_flash();

create or replace function public._mirror_like_to_flash()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare v_flash uuid;
begin
  begin
    if TG_OP = 'DELETE' then
      if OLD.publication_id is not null then
        delete from public.flash_likes fl using public.flashes f
         where f.origin_publication_id = OLD.publication_id and fl.flash_id = f.id and fl.profile_id = OLD.profile_id;
      end if;
      return OLD;
    end if;
    if NEW.publication_id is not null then
      v_flash := public.publication_to_flash(NEW.publication_id);
      if v_flash is not null then
        insert into public.flash_likes (flash_id, profile_id, created_at) values (v_flash, NEW.profile_id, NEW.created_at)
        on conflict do nothing;
      end if;
    end if;
  exception when others then
    raise warning 'espelho curtida->flash: %', sqlerrm;
  end;
  return coalesce(NEW, OLD);
end $$;
drop trigger if exists zz_likes_mirror_flash on public.likes;
create trigger zz_likes_mirror_flash after insert on public.likes for each row execute function public._mirror_like_to_flash();
drop trigger if exists zz_likes_mirror_flash_delete on public.likes;
create trigger zz_likes_mirror_flash_delete after delete on public.likes for each row execute function public._mirror_like_to_flash();

create or replace function public._mirror_comment_to_flash()
returns trigger language plpgsql security definer set search_path to 'public'
as $$
declare v_flash uuid;
begin
  if (TG_OP = 'DELETE' and OLD.publication_id is null) or (TG_OP <> 'DELETE' and NEW.publication_id is null) then
    return coalesce(NEW, OLD);
  end if;
  begin
    if TG_OP = 'DELETE' then
      delete from public.flash_comments where id = OLD.id;
      return OLD;
    end if;
    v_flash := public.publication_to_flash(NEW.publication_id);
    if v_flash is not null then
      if TG_OP = 'INSERT' then
        insert into public.flash_comments (id, flash_id, author_id, content, created_at, parent_comment_id)
        values (NEW.id, v_flash, NEW.profile_id, coalesce(NEW.content, ''), NEW.created_at, NEW.parent_comment_id)
        on conflict (id) do nothing;
      else
        update public.flash_comments set content = coalesce(NEW.content, '') where id = NEW.id;
      end if;
    end if;
  exception when others then
    raise warning 'espelho comentario->flash: %', sqlerrm;
  end;
  return coalesce(NEW, OLD);
end $$;
drop trigger if exists zz_comments_mirror_flash on public.comments;
create trigger zz_comments_mirror_flash after insert or update of content or delete on public.comments
  for each row execute function public._mirror_comment_to_flash();

-- 5) Cópia inicial de tudo que já existe (publicações, curtidas e comentários; respostas na mesma ordem)
do $$
declare r record; n_pub int := 0; n_erro int := 0;
begin
  for r in select id from public.products where listing_type = 'publication' order by created_at loop
    begin
      perform public.publication_to_flash(r.id);
      n_pub := n_pub + 1;
    exception when others then
      n_erro := n_erro + 1;
      raise warning 'publicacao % nao copiada: %', r.id, sqlerrm;
    end;
  end loop;
  raise notice 'publicacoes copiadas: %, com erro: %', n_pub, n_erro;

  insert into public.flash_likes (flash_id, profile_id, created_at)
  select f.id, l.profile_id, l.created_at
    from public.likes l join public.flashes f on f.origin_publication_id = l.publication_id
   where l.publication_id is not null
  on conflict do nothing;

  insert into public.flash_comments (id, flash_id, author_id, content, created_at, parent_comment_id)
  select c.id, f.id, c.profile_id, coalesce(c.content, ''), c.created_at, c.parent_comment_id
    from public.comments c join public.flashes f on f.origin_publication_id = c.publication_id
   where c.publication_id is not null
   order by c.created_at
  on conflict (id) do nothing;
end $$;
