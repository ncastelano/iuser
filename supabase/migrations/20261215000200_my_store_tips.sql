-- Apoios que a PRÓPRIA pessoa enviou (página Apoios e clubes da v4). store_tips não tem acesso direto para o app
-- (REVOKE ALL): a leitura sai por esta função, só do próprio usuário (auth.uid()), e devolve só o necessário.
CREATE OR REPLACE FUNCTION public.get_my_store_tips(p_limit integer DEFAULT 50)
RETURNS TABLE (id uuid, store_name text, store_slug text, amount_cents integer, message text, status text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT t.id, s.name, s."storeSlug", t.amount_cents, t.message, t.status, t.created_at
  FROM public.store_tips t
  JOIN public.stores s ON s.id = t.store_id
  WHERE t.tipper_id = auth.uid()
  ORDER BY t.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)
$$;
REVOKE ALL ON FUNCTION public.get_my_store_tips(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_store_tips(integer) TO authenticated;
