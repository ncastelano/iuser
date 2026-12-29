-- Flash: o ciclo não acaba mais. Quando uma categoria esgota o que a pessoa ainda não viu, o app
-- recomeça a volta e pede os itens com p_ignore_seen = true (ignora o histórico de vistos por categoria).
-- Só muda a assinatura de get_flash_cycle_items (novo parâmetro com padrão false); quem não manda o
-- parâmetro continua com o comportamento de antes.
-- Rollback: supabase/rollbacks/flash_cycle_loop_rollback.sql

drop function if exists public.get_flash_cycle_items(text, integer, text[], uuid);
CREATE OR REPLACE FUNCTION public.get_flash_cycle_items(p_kind text, p_limit integer DEFAULT 6, p_exclude text[] DEFAULT '{}'::text[], p_exclude_store uuid DEFAULT NULL::uuid, p_ignore_seen boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    select coalesce(jsonb_agg(jsonb_build_object(
        'key', c.key, 'id', c.item_id, 'kind', p_kind, 'title', c.title, 'text', c.descr, 'at', c.at, 'price', c.price,
        'reason', c.reason, 'href', c.href,
        'who', jsonb_build_object('name', c.who_name, 'slug', c.who_slug, 'avatar', c.who_avatar, 'bucket', c.who_bucket),
        'store', case when c.store_id is null then null
                      else jsonb_build_object('id', c.store_id, 'name', c.store_name, 'slug', c.store_slug, 'logo', c.store_logo) end,
        'image', case when c.image_path is null then null
                      else jsonb_build_object('bucket', c.image_bucket, 'path', c.image_path) end
    ) order by c.at desc nulls last), '[]'::jsonb)
    from (
        select * from (
            select * from public._flash_cycle_candidates(p_kind, 5000)
            union all
            select * from public._flash_cycle_candidates_v2(p_kind, 5000)
        ) u
        where not (u.key = any (coalesce(p_exclude, '{}')))
          and not (u.item_id::text = any (coalesce(p_exclude, '{}')))
          and (p_kind <> 'product_other_store' or p_exclude_store is null or u.store_id is distinct from p_exclude_store)
          and not exists (select 1 from public.flash_feed_prefs f
                          where f.profile_id = auth.uid() and f.kind = p_kind and not f.enabled)
          and (p_ignore_seen or not exists (select 1 from public.flash_category_seen cs
                          where cs.profile_id = auth.uid() and cs.kind = p_kind and cs.item_key = u.key))
          and not exists (select 1 from public.products pr
                          where pr.id = u.item_id and pr.flash_visible = false)
        order by u.at desc nulls last
        limit greatest(p_limit, 1)
    ) c;
$function$;
