-- Desfaz a migration 20261130000175 (volta a confirm_appointment ao estado anterior, SEM a checagem de quem chama).
-- Use só em emergência: a versão anterior deixa qualquer pessoa confirmar o convite de outra.
CREATE OR REPLACE FUNCTION public.confirm_appointment(incoming_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $function$
DECLARE
  incoming_record appointments%ROWTYPE;
BEGIN
  SELECT * INTO incoming_record FROM appointments WHERE id = incoming_id AND direction = 'incoming' AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Convite não encontrado ou já confirmado/recusado';
  END IF;

  UPDATE appointments SET status = 'confirmed', updated_at = NOW() WHERE id = incoming_id;

  UPDATE appointments
  SET status = 'confirmed', updated_at = NOW()
  WHERE store_id = incoming_record.store_id
    AND date = incoming_record.date
    AND time = incoming_record.time
    AND owner_id = incoming_record.owner_id
    AND customer_id = incoming_record.owner_id
    AND direction = 'outgoing'
    AND status = 'pending';
END;
$function$;

GRANT EXECUTE ON FUNCTION public.confirm_appointment(uuid) TO PUBLIC, anon, authenticated, service_role;
ALTER FUNCTION public.confirm_appointment(uuid) RESET search_path;
