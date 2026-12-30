-- O motorista escolhe se o passageiro vê o ROSTO (selfie) dele antes de aceitar a corrida. Padrão: NÃO mostra.
-- Só o próprio motorista muda, pela função set_show_face_to_passenger. A selfie só sai para o passageiro quando este campo é verdadeiro.
ALTER TABLE public.driver_pricing ADD COLUMN IF NOT EXISTS show_face_to_passenger boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.set_show_face_to_passenger(p_show boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    UPDATE public.driver_pricing SET show_face_to_passenger = COALESCE(p_show, false) WHERE driver_id = auth.uid();
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'no_driver'); END IF;
    RETURN jsonb_build_object('ok', true, 'show', COALESCE(p_show, false));
END;
$function$;
REVOKE ALL ON FUNCTION public.set_show_face_to_passenger(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_show_face_to_passenger(boolean) TO authenticated;
