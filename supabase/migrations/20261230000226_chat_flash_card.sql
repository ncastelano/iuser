-- Chat: uma mensagem pode citar um FLASH (cartão do flash dentro da conversa), como já cita loja, produto ou perfil.
-- Rollback: supabase/rollbacks/chat_flash_card_rollback.sql

-- 1) a mensagem guarda o flash citado (some se o flash for apagado)
alter table public.direct_messages
    add column if not exists ref_flash_id uuid references public.flashes(id) on delete set null;

-- 2) continua valendo "no máximo um cartão por mensagem", agora contando o flash também
alter table public.direct_messages drop constraint if exists direct_messages_one_ref;
alter table public.direct_messages add constraint direct_messages_one_ref
    check (num_nonnulls(ref_product_id, ref_request_id, ref_store_id, ref_profile_id, ref_flash_id) <= 1);

-- 3) dados do cartão do flash: só o que já aparece no Flash público (texto, mídia, autor), sem nada privado
create or replace function public.get_flash_share_cards(p_flashes uuid[])
 returns jsonb language sql stable security definer set search_path to 'public'
as $function$
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', f.id, 'content', left(coalesce(f.content, ''), 140), 'media_url', f.media_url, 'media_type', f.media_type,
        'created_at', f.created_at, 'author_name', pr.name, 'author_slug', pr."profileSlug", 'author_avatar', pr.avatar_url)), '[]'::jsonb)
    from public.flashes f
    join public.profiles pr on pr.id = f.author_id
    where f.id = any (coalesce(p_flashes, '{}'))
      and coalesce(pr.is_active, true) and not coalesce(pr.is_blocked, false)
      and not public._is_hidden('flash', f.id);
$function$;
revoke all on function public.get_flash_share_cards(uuid[]) from public;
grant execute on function public.get_flash_share_cards(uuid[]) to anon, authenticated;
