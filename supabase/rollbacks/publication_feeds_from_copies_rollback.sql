-- Rollback de 20261230000231: volta os ramos 'publication' de get_flash_feed e get_flash_filtered a ler products.
-- Não mexe em dados (as cópias continuam em flashes; só deixam de ser a fonte dos feeds).
do $$
declare
  v_def text;
  v_novo text;
begin
  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p where p.proname = 'get_flash_feed' and p.pronamespace = 'public'::regnamespace
   order by p.oid limit 1;
  v_novo := regexp_replace(v_def,
    $p$SELECT 'publication', f\.id, f\.created_at, f\.author_id, NULL::text, f\.content.*?WHERE f\.origin_publication_id IS NOT NULL AND NOT public\._is_hidden\('flash', f\.id\)$p$,
    $r$SELECT 'publication', pr.id, pr.created_at, pr.owner_id, pr.name, pr.description, pr.image_url,
               CASE WHEN pr.image_url IS NOT NULL THEN 'image' END,
               (SELECT count(*)::int FROM public.likes l WHERE l.publication_id = pr.id),
               (SELECT count(*)::int FROM public.comments c WHERE c.publication_id = pr.id), 0,
               EXISTS (SELECT 1 FROM public.likes l WHERE l.publication_id = pr.id AND l.profile_id = (SELECT auth.uid())),
               pr.slug, NULL::text
          FROM public.products pr
         WHERE pr.listing_type = 'publication' AND pr.is_active AND pr.store_id IS NULL$r$);
  execute v_novo;

  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p where p.proname = 'get_flash_filtered' and p.pronamespace = 'public'::regnamespace
   order by p.oid limit 1;
  v_novo := regexp_replace(v_def,
    $p$SELECT 'publication', f\.id, f\.created_at, f\.author_id, f\.store_id.*?AND \(CASE WHEN p_filter = 'stores' THEN f\.store_id IS NOT NULL ELSE f\.store_id IS NULL END\)$p$,
    $r$SELECT 'publication', pr.id, pr.created_at, pr.owner_id, pr.store_id, pr.name, pr.description, pr.image_url,
               CASE WHEN pr.image_url IS NOT NULL THEN 'image' END,
               (SELECT count(*)::int FROM public.likes l WHERE l.publication_id = pr.id),
               (SELECT count(*)::int FROM public.comments c WHERE c.publication_id = pr.id), 0, pr.stickers,
               EXISTS (SELECT 1 FROM public.likes l, me WHERE l.publication_id = pr.id AND l.profile_id = me.uid),
               pr.slug, NULL::text, NULL::double precision, NULL::double precision
          FROM public.products pr
         WHERE pr.listing_type = 'publication' AND pr.is_active
           AND NOT public._is_hidden('publication', pr.id)
           AND p_filter <> 'nearby'
           AND (CASE WHEN p_filter = 'stores' THEN pr.store_id IS NOT NULL ELSE pr.store_id IS NULL END)$r$);
  execute v_novo;
end $$;
