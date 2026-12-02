-- Rollback da migration 20261130000211: devolve as linhas de cadastro e o valor base antigo do WhatsApp.
begin;
INSERT INTO public.service_pricing (service_type, label, base_price, postpaid_price) VALUES
 ('product_fee', 'Produto novo cadastrado', 0.50, 0.50),
 ('publication_fee', 'Publicação nova', 0.50, 0.50),
 ('service_listing_fee', 'Serviço publicado (perfil ou loja)', 0.50, 0.50),
 ('rental_listing_fee', 'Imóvel anunciado para aluguel', 0.50, 0.50)
ON CONFLICT (service_type) DO NOTHING;
UPDATE public.service_pricing SET base_price = 0.10, updated_at = now() WHERE service_type = 'whatsapp_bot_message_fee';
commit;
