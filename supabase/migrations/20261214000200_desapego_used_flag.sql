-- Desapego de LOJA: continua um produto de venda (listing_type 'sale', então carrinho, catálogo e pedido não mudam),
-- só marcado como USADO. O desapego de PERFIL usa listing_type 'desapego' (ver 20261214000100).
alter table public.products add column if not exists is_used boolean not null default false;
