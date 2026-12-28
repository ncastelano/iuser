-- Flash: quantas visualizações tem cada item que aparece no feed (loja, perfil, produto, flash).
-- Só devolve CONTAGENS (nunca quem visitou). Rollback: supabase/rollbacks/feed_view_counts_rollback.sql
create or replace function public.get_item_view_counts(p_type text, p_ids uuid[])
 returns table(target_id uuid, views bigint)
 language sql stable security definer set search_path to 'public'
as $function$
    select iv.target_id, count(*)::bigint
    from public.item_visits iv
    where iv.target_type = p_type
      and iv.action = 'view'
      and iv.target_id = any (coalesce(p_ids, '{}'))
    group by iv.target_id;
$function$;
revoke all on function public.get_item_view_counts(text, uuid[]) from public;
grant execute on function public.get_item_view_counts(text, uuid[]) to anon, authenticated;
