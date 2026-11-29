-- Rollback da 20261130000162 (links pessoais fora de lugar público). Tira os gatilhos e as funções.
-- NÃO desfaz a troca de segredo das corridas nem traz de volta as publicações apagadas (o link vazado não deve voltar).
DROP TRIGGER IF EXISTS products_refuse_private_link ON public.products;
DROP TRIGGER IF EXISTS community_messages_refuse_private_link ON public.community_messages;
DROP TRIGGER IF EXISTS flashes_refuse_private_link ON public.flashes;
DROP TRIGGER IF EXISTS flash_comments_refuse_private_link ON public.flash_comments;
DROP TRIGGER IF EXISTS comments_refuse_private_link ON public.comments;
DROP TRIGGER IF EXISTS product_reviews_refuse_private_link ON public.product_reviews;
DROP FUNCTION IF EXISTS public._refuse_private_link();
DROP FUNCTION IF EXISTS public._has_private_link(text);
