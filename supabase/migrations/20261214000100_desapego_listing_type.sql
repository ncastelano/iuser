-- Desapego: produto USADO que a pessoa vende (do próprio perfil ou de uma loja).
-- Só amplia o CHECK de listing_type; nenhuma permissão nova (quem cria é o dono, como nos outros anúncios).
alter table public.products drop constraint if exists products_listing_type_check;
alter table public.products add constraint products_listing_type_check
    check (listing_type = any (array['sale'::text, 'publication'::text, 'vip_campaign'::text, 'service_offer'::text, 'desapego'::text]));
