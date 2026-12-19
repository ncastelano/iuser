-- Volta o CHECK de listing_type ao de antes do desapego.
-- Antes de rodar: apagar (ou passar para 'sale') os produtos com listing_type = 'desapego'.
update public.products set listing_type = 'sale' where listing_type = 'desapego';
alter table public.products drop constraint if exists products_listing_type_check;
alter table public.products add constraint products_listing_type_check
    check (listing_type = any (array['sale'::text, 'publication'::text, 'vip_campaign'::text, 'service_offer'::text]));
