-- Confirmação de leitura (como no WhatsApp): cada pessoa escolhe se mostra os traços de "visto".
-- Regra: só aparece "visto" (dois traços) se AS DUAS pessoas deixaram a confirmação ligada.
-- Desligada, a pessoa não envia confirmação de leitura e também não vê a das outras (regra do WhatsApp).
-- Fica em profile_presence (privada: só a própria pessoa lê a linha dela; a escrita é só pela função abaixo).

ALTER TABLE public.profile_presence ADD COLUMN IF NOT EXISTS read_receipts boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.set_read_receipts(p_value boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
    IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Entre para mudar a confirmação de leitura.' USING ERRCODE = '42501'; END IF;
    INSERT INTO public.profile_presence (profile_id, read_receipts) VALUES (auth.uid(), COALESCE(p_value, true))
    ON CONFLICT (profile_id) DO UPDATE SET read_receipts = EXCLUDED.read_receipts;
END $$;
REVOKE ALL ON FUNCTION public.set_read_receipts(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_read_receipts(boolean) TO authenticated;

-- "visto" da outra pessoa (1 a 1). Nulo = ainda não visto OU alguma das duas pessoas desligou a confirmação.
CREATE OR REPLACE FUNCTION public.chat_other_read_at(p_conv uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me uuid := auth.uid(); v_at timestamptz; v_mine boolean;
BEGIN
    IF v_me IS NULL OR NOT public._can_access_conversation(p_conv, v_me) THEN
        RAISE EXCEPTION 'Conversa não encontrada.' USING ERRCODE = '42501';
    END IF;
    SELECT COALESCE((SELECT pp.read_receipts FROM public.profile_presence pp WHERE pp.profile_id = v_me), true) INTO v_mine;
    IF NOT COALESCE(v_mine, true) THEN RETURN NULL; END IF;          -- quem desligou não vê a confirmação das outras

    SELECT min(cm.last_read_at) INTO v_at
      FROM public.conversation_members cm
      LEFT JOIN public.profile_presence pp ON pp.profile_id = cm.profile_id
     WHERE cm.conversation_id = p_conv AND cm.profile_id <> v_me AND cm.status = 'active'
       AND COALESCE(pp.read_receipts, true);                           -- quem desligou não envia a confirmação
    RETURN v_at;
END $$;
REVOKE ALL ON FUNCTION public.chat_other_read_at(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_other_read_at(uuid) TO authenticated;
