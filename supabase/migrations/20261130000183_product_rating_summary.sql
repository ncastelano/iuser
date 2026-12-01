-- Auditoria de 01/12/2026, item A4: a vitrine e os cartões de serviço baixavam TODAS as linhas de avaliação dos produtos
-- para calcular média e quantidade no navegador (e o PostgREST corta em 1.000 linhas, então a média ficava errada).
-- Esta função devolve soma e quantidade por produto, calculadas no banco. SECURITY INVOKER: quem chama vê só o que o
-- RLS de product_reviews já deixa ver (conteúdo oculto por denúncia continua fora). Rollback: supabase/rollbacks/product_rating_summary_rollback.sql
CREATE OR REPLACE FUNCTION public.get_product_rating_summary(p_ids uuid[])
RETURNS TABLE (product_id uuid, rating_sum bigint, rating_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT r.product_id, sum(r.rating)::bigint, count(*)::bigint
  FROM public.product_reviews r
  WHERE r.product_id = ANY (p_ids)
  GROUP BY r.product_id;
$$;
GRANT EXECUTE ON FUNCTION public.get_product_rating_summary(uuid[]) TO anon, authenticated;
