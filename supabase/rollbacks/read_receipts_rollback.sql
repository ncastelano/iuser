-- Desfaz 20261130000158_read_receipts.sql: volta chat_other_read_at à versão da 20261130000141 e remove a configuração.
CREATE OR REPLACE FUNCTION public.chat_other_read_at(p_conv uuid)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me uuid := auth.uid(); v_at timestamptz;
BEGIN
    IF v_me IS NULL OR NOT public._can_access_conversation(p_conv, v_me) THEN
        RAISE EXCEPTION 'Conversa não encontrada.' USING ERRCODE = '42501';
    END IF;
    SELECT min(cm.last_read_at) INTO v_at
      FROM public.conversation_members cm
     WHERE cm.conversation_id = p_conv AND cm.profile_id <> v_me AND cm.status = 'active';
    RETURN v_at;
END $$;
DROP FUNCTION IF EXISTS public.set_read_receipts(boolean);
ALTER TABLE public.profile_presence DROP COLUMN IF EXISTS read_receipts;
