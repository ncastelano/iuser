-- iUser — sem taxa de CADASTRO (decisão de 02/12/2026): cadastrar produto, publicar, publicar serviço e anunciar imóvel
-- deixam de gerar cobrança no Pós-pago. As taxas sobre o negócio continuam (pedido pago, corrida, agendamento, candidatura,
-- venda presencial, pagamento de clube, mensagem do bot). A ativação da agenda (uma vez) também continua.
-- As cobranças já lançadas NÃO são apagadas: continuam no extrato e na dívida, até decisão do dono.
-- Rollback: supabase/rollbacks/no_listing_fees_rollback.sql

-- produto e publicação e serviço de perfil/loja: o gatilho segue, mas não cobra mais
CREATE OR REPLACE FUNCTION public.accrue_postpaid_product_fee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    -- sem taxa de cadastro (ver a migration 20261130000210)
    RETURN NEW;
END
$$;

-- imóvel anunciado: o gatilho segue, mas não cobra mais
CREATE OR REPLACE FUNCTION public.accrue_postpaid_rental_fee()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    -- sem taxa de cadastro (ver a migration 20261130000210)
    RETURN NEW;
END
$$;

-- Os preços dos quatro tipos continuam na tabela service_pricing (a regra exige valor > 0), mas as funções não leem mais.
