-- Cópias de publicação de LOJA no feed geral do Flash mostram o nome, o @ e o logo da LOJA (e não do dono).
-- Só troca o SELECT final de get_flash_feed (mesmas colunas). Confere o trecho exato antes de trocar.
-- Rollback: supabase/rollbacks/flash_feed_copy_store_name_rollback.sql
do $$
declare
  v_def text;
  v_novo text;
  a text := $a$    SELECT i.kind, i.id, i.created_at, i.author_id, p.name, p."profileSlug", p.avatar_url, i.title, i.content, i.media_url, i.media_type,$a$;
  b text := $b$      JOIN public.profiles p ON p.id = i.author_id
     WHERE COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)$b$;
begin
  select pg_get_functiondef(p.oid) into v_def
    from pg_proc p where p.proname = 'get_flash_feed' and p.pronamespace = 'public'::regnamespace
   order by p.oid limit 1;
  if v_def is null then raise exception 'get_flash_feed nao encontrada'; end if;
  if position(a in v_def) = 0 or position(b in v_def) = 0 then raise exception 'trecho de get_flash_feed diferente do esperado'; end if;
  v_novo := replace(v_def, a, $n$    SELECT i.kind, i.id, i.created_at, i.author_id,
           CASE WHEN fx.store_id IS NOT NULL THEN s.name ELSE p.name END,
           CASE WHEN fx.store_id IS NOT NULL THEN s."storeSlug" ELSE p."profileSlug" END,
           CASE WHEN fx.store_id IS NOT NULL THEN s.logo_url ELSE p.avatar_url END,
           i.title, i.content, i.media_url, i.media_type,$n$);
  v_novo := replace(v_novo, b, $n$      JOIN public.profiles p ON p.id = i.author_id
      LEFT JOIN public.flashes fx ON fx.id = i.id AND i.kind = 'publication'
      LEFT JOIN public.stores s ON s.id = fx.store_id
     WHERE COALESCE(p.is_active, true) AND NOT COALESCE(p.is_blocked, false)
       AND (fx.store_id IS NULL OR (s.is_active AND NOT COALESCE(s.is_private, false)))$n$);
  execute v_novo;
end $$;
