-- Publicações (de pessoas e de lojas) passam a sair das CÓPIAS em flashes (origin_publication_id), e não mais de products.
-- Troca só o ramo 'publication' de get_flash_feed e de get_flash_filtered. A publicação original continua intacta.
-- Cada publicação aparece UMA vez: o ramo de flash já exclui as cópias (migração ...229).
-- Confere que o trecho existe exatamente uma vez antes de trocar; se não achar, para sem alterar nada.
-- Rollback: supabase/rollbacks/publication_feeds_from_copies_rollback.sql
do $$
declare
  v_def text;
  v_novo text;
begin
  -- get_flash_feed: ramo das publicações (agora as cópias)
  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p where p.proname = 'get_flash_feed' and p.pronamespace = 'public'::regnamespace
   order by p.oid limit 1;
  if v_def is null then raise exception 'get_flash_feed nao encontrada'; end if;
  if (select count(*) from regexp_matches(v_def, $p$SELECT 'publication', pr\.id.*?WHERE pr\.listing_type = 'publication' AND pr\.is_active AND pr\.store_id IS NULL$p$, 'g')) <> 1 then
    raise exception 'ramo publication de get_flash_feed nao casou exatamente uma vez';
  end if;
  v_novo := regexp_replace(v_def,
    $p$SELECT 'publication', pr\.id.*?WHERE pr\.listing_type = 'publication' AND pr\.is_active AND pr\.store_id IS NULL$p$,
    $r$SELECT 'publication', f.id, f.created_at, f.author_id, NULL::text, f.content, f.media_url, f.media_type,
               f.like_count, f.comment_count, f.share_count,
               EXISTS (SELECT 1 FROM public.flash_likes l WHERE l.flash_id = f.id AND l.profile_id = (SELECT auth.uid())),
               NULL::text, f.place_label
          FROM public.flashes f
         WHERE f.origin_publication_id IS NOT NULL AND NOT public._is_hidden('flash', f.id)$r$);
  execute v_novo;

  -- get_flash_filtered: ramo das publicações (o filtro Lojas usa store_id)
  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p where p.proname = 'get_flash_filtered' and p.pronamespace = 'public'::regnamespace
   order by p.oid limit 1;
  if v_def is null then raise exception 'get_flash_filtered nao encontrada'; end if;
  if (select count(*) from regexp_matches(v_def, $p$SELECT 'publication', pr\.id.*?AND \(CASE WHEN p_filter = 'stores' THEN pr\.store_id IS NOT NULL ELSE pr\.store_id IS NULL END\)$p$, 'g')) <> 1 then
    raise exception 'ramo publication de get_flash_filtered nao casou exatamente uma vez';
  end if;
  v_novo := regexp_replace(v_def,
    $p$SELECT 'publication', pr\.id.*?AND \(CASE WHEN p_filter = 'stores' THEN pr\.store_id IS NOT NULL ELSE pr\.store_id IS NULL END\)$p$,
    $r$SELECT 'publication', f.id, f.created_at, f.author_id, f.store_id, NULL::text, f.content, f.media_url, f.media_type,
               f.like_count, f.comment_count, f.share_count, f.stickers,
               EXISTS (SELECT 1 FROM public.flash_likes l, me WHERE l.flash_id = f.id AND l.profile_id = me.uid),
               NULL::text, NULL::text, NULL::double precision, NULL::double precision
          FROM public.flashes f
         WHERE f.origin_publication_id IS NOT NULL
           AND NOT public._is_hidden('flash', f.id)
           AND p_filter <> 'nearby'
           AND (CASE WHEN p_filter = 'stores' THEN f.store_id IS NOT NULL ELSE f.store_id IS NULL END)$r$);
  execute v_novo;
end $$;
