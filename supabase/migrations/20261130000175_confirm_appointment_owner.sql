-- Auditoria de 30/11/2026, item A1: confirm_appointment aceitava QUALQUER chamada, até sem login.
-- Antes: SECURITY DEFINER sem conferir quem chama, executável por anon e authenticated, sem search_path fixo.
-- Quem conhecesse o id de um convite pendente confirmava o agendamento de outra pessoa.
-- Agora:
--   1) só quem RECEBEU o convite confirma: no convite 'incoming', o convidado é customer_id (quem convidou é owner_id);
--   2) só usuário logado executa (revogado de PUBLIC e anon);
--   3) search_path fixo em public (evita sequestro de função);
--   4) convite pessoal (sem loja) também confirma a cópia de quem convidou: antes comparava store_id = NULL, que nunca
--      é verdadeiro, e a cópia 'outgoing' ficava pendente para sempre.
-- A regra da entrada (Pix) continua valendo pelo gatilho appointment_deposit_guard.
-- Rollback: supabase/rollbacks/confirm_appointment_owner_rollback.sql · Cenários: supabase/tests/confirm_appointment_scenarios.sql

CREATE OR REPLACE FUNCTION public.confirm_appointment(incoming_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  incoming_record appointments%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Entre na sua conta para aceitar o convite.' USING ERRCODE = '42501', HINT = 'login_required';
  END IF;

  SELECT * INTO incoming_record FROM appointments WHERE id = incoming_id AND direction = 'incoming' AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Convite não encontrado ou já confirmado/recusado';
  END IF;

  -- só o convidado confirma o próprio convite
  IF incoming_record.customer_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Só quem recebeu o convite pode aceitá-lo.' USING ERRCODE = '42501', HINT = 'not_invitee';
  END IF;

  UPDATE appointments SET status = 'confirmed', updated_at = NOW() WHERE id = incoming_id;

  -- a cópia de quem convidou (mesma loja ou sem loja, mesmo dia e hora)
  UPDATE appointments
  SET status = 'confirmed', updated_at = NOW()
  WHERE store_id IS NOT DISTINCT FROM incoming_record.store_id
    AND date = incoming_record.date
    AND time = incoming_record.time
    AND owner_id = incoming_record.owner_id
    AND customer_id = incoming_record.owner_id
    AND direction = 'outgoing'
    AND status = 'pending';
END;
$function$;

REVOKE ALL ON FUNCTION public.confirm_appointment(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.confirm_appointment(uuid) TO authenticated, service_role;
