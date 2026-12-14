-- Agendamento de loja na agenda PESSOAL do dono (14/12/2026).
-- Decisão do dono: cada agendamento de loja escolhe se aparece na agenda pessoal de quem atende ("mostrar na minha agenda").
-- NÃO confundir com appointments.is_public (esse é o link público de visualização, outra coisa).

ALTER TABLE public.appointments
    ADD COLUMN IF NOT EXISTS show_on_profile_agenda boolean NOT NULL DEFAULT false;

-- Só quem atende (provider_profile_id) muda o próprio agendamento. Nada além da flag.
CREATE OR REPLACE FUNCTION public.set_appointment_profile_visibility(p_appointment uuid, p_show boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid uuid := auth.uid();
    v_provider uuid;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;
    SELECT provider_profile_id INTO v_provider FROM public.appointments WHERE id = p_appointment;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found' USING ERRCODE = 'P0002';
    END IF;
    IF v_provider IS DISTINCT FROM v_uid THEN
        RAISE EXCEPTION 'not_provider' USING ERRCODE = '42501';
    END IF;
    UPDATE public.appointments
       SET show_on_profile_agenda = COALESCE(p_show, false)
     WHERE id = p_appointment;
    RETURN COALESCE(p_show, false);
END;
$$;

REVOKE ALL ON FUNCTION public.set_appointment_profile_visibility(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_appointment_profile_visibility(uuid, boolean) TO authenticated;
