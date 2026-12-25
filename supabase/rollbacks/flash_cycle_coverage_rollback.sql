-- Desfaz 20261230000218: volta o corte antigo dos candidatos, tira as três posições novas e o tipo novo do CHECK.
-- A novidade 3.0.76 fica (é histórico do Fórum). Lê/escreve public.flash_cycle_slots e as funções do ciclo.
delete from public.flash_cycle_slots where kind in ('new_store', 'new_product', 'new_agenda');
alter table public.flash_cycle_slots drop constraint if exists flash_cycle_slots_kind_check;
alter table public.flash_cycle_slots add constraint flash_cycle_slots_kind_check check (kind = any (array[
    'followed_store_news', 'followed_person_news', 'promotion', 'joined',
    'flash', 'store_last_item', 'product_other_store', 'person_post', 'store_post',
    'new_store_first_product', 'desapegando', 'digital',
    'near_person', 'near_store', 'near_service', 'near_product'
]::text[]));
drop function if exists public._flash_cycle_candidates_v2(text, integer);
create or replace function public.get_flash_cycle_items(p_kind text, p_limit integer default 6, p_exclude text[] default '{}', p_exclude_store uuid default null)
returns jsonb language sql stable security definer set search_path to 'public' as $$
    select coalesce(jsonb_agg(jsonb_build_object(
        'key', c.key, 'id', c.item_id, 'kind', p_kind, 'title', c.title, 'text', c.descr, 'at', c.at, 'price', c.price,
        'reason', c.reason, 'href', c.href,
        'who', jsonb_build_object('name', c.who_name, 'slug', c.who_slug, 'avatar', c.who_avatar, 'bucket', c.who_bucket),
        'store', case when c.store_id is null then null
                      else jsonb_build_object('id', c.store_id, 'name', c.store_name, 'slug', c.store_slug, 'logo', c.store_logo) end,
        'image', case when c.image_path is null then null
                      else jsonb_build_object('bucket', c.image_bucket, 'path', c.image_path) end
    ) order by c.at desc), '[]'::jsonb)
    from (
        select * from public._flash_cycle_candidates(p_kind, greatest(p_limit, 1) * 8 + 40) c
        where not (c.key = any (coalesce(p_exclude, '{}')))
          and not (c.item_id::text = any (coalesce(p_exclude, '{}')))
          and (p_kind <> 'product_other_store' or p_exclude_store is null or c.store_id is distinct from p_exclude_store)
        order by c.at desc
        limit greatest(p_limit, 1)
    ) c;
$$;
