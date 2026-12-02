-- iUser — tabela de preços sem o que não é mais cobrado (decisão de 02/12/2026):
-- cadastrar produto, publicar, publicar serviço e anunciar imóvel NÃO geram cobrança no Pós-pago
-- (ver a migration 20261130000210, que tirou a cobrança dos gatilhos). As linhas desses tipos saem da tabela.
-- O histórico (driver_postpaid_charges) não muda: as cobranças antigas continuam no extrato.
-- Também alinha o valor base do bot de WhatsApp com o Pré-pago (R$ 0,25); o Pós-pago segue em whatsapp_bot_message_fee_postpaid (R$ 0,50).
-- Rollback: supabase/rollbacks/no_listing_fee_rows_rollback.sql

DELETE FROM public.service_pricing
 WHERE service_type IN ('product_fee', 'publication_fee', 'service_listing_fee', 'rental_listing_fee');

UPDATE public.service_pricing
   SET base_price = 0.25, updated_at = now()
 WHERE service_type = 'whatsapp_bot_message_fee';
