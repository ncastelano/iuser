-- iUser — dívida do Pós-pago ao assinar o Pré-pago (decisão de 02/12/2026):
--   • dívida de até R$ 60 NÃO é cobrada ao assinar o Pré-pago (a dívida é zerada quando o Pré-pago ativa);
--   • dívida acima de R$ 60: a pessoa paga antes (a compra do Pré-pago é recusada até quitar).
-- O limite (R$ 60) mora em postpaid_settings.prepaid_free_debt_limit. Nada de "bonificação" no texto.
-- Rollback: supabase/rollbacks/prepaid_debt_rule_rollback.sql

ALTER TABLE public.postpaid_settings
    ADD COLUMN IF NOT EXISTS prepaid_free_debt_limit numeric(10,2) NOT NULL DEFAULT 60 CHECK (prepaid_free_debt_limit >= 0);

-- novo tipo de lançamento: a dívida que deixou de ser cobrada ao assinar o Pré-pago
ALTER TABLE public.driver_postpaid_charges DROP CONSTRAINT IF EXISTS driver_postpaid_charges_type_check;
ALTER TABLE public.driver_postpaid_charges ADD CONSTRAINT driver_postpaid_charges_type_check CHECK (type = ANY (ARRAY[
    'ride_fee','service_fee','order_fee','in_person_fee','product_fee','publication_fee','service_listing_fee',
    'schedule_activation_fee','appointment_fee','whatsapp_bot_message_fee','rental_listing_fee','club_payment_fee',
    'payment','buzina','debt_forgiven']::text[]));

-- limite público (o app mostra o valor)
CREATE OR REPLACE FUNCTION public.get_prepaid_free_debt_limit()
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT COALESCE((SELECT prepaid_free_debt_limit FROM public.postpaid_settings WHERE id), 60)
$$;
GRANT EXECUTE ON FUNCTION public.get_prepaid_free_debt_limit() TO anon, authenticated, service_role;

-- a própria pessoa: quanto deve e se pode assinar o Pré-pago
CREATE OR REPLACE FUNCTION public.get_my_prepaid_debt_status()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE jsonb_build_object(
        'debt', public.get_driver_postpaid_debt(auth.uid()),
        'limit', public.get_prepaid_free_debt_limit(),
        'mustPay', public.get_driver_postpaid_debt(auth.uid()) > public.get_prepaid_free_debt_limit()
    ) END
$$;
GRANT EXECUTE ON FUNCTION public.get_my_prepaid_debt_status() TO authenticated;

-- ao ativar o Pré-pago: se a dívida é de até o limite, ela deixa de ser cobrada (lançamento 'debt_forgiven').
-- Devolve o valor que deixou de ser cobrado (0 se não havia dívida ou se passou do limite).
CREATE OR REPLACE FUNCTION public._settle_debt_on_prepaid(p_driver uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    v_debt numeric;
BEGIN
    IF p_driver IS NULL THEN RETURN 0; END IF;
    v_debt := public.get_driver_postpaid_debt(p_driver);
    IF v_debt <= 0 OR v_debt > public.get_prepaid_free_debt_limit() THEN RETURN 0; END IF;
    INSERT INTO public.driver_postpaid_charges (driver_id, type, amount)
    VALUES (p_driver, 'debt_forgiven', -v_debt);
    RETURN v_debt;
END
$$;
REVOKE ALL ON FUNCTION public._settle_debt_on_prepaid(uuid) FROM PUBLIC, anon, authenticated;
