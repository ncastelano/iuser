-- Desfaz a migration 20261130000183: remove a função de média no banco (o app volta a ler as linhas, se o código antigo for publicado).
DROP FUNCTION IF EXISTS public.get_product_rating_summary(uuid[]);
