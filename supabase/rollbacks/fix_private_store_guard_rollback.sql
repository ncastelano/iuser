-- Rollback da 20261130000217: volta à versão da 20261130000116 (que quebra a criação de pedido de loja).
CREATE OR REPLACE FUNCTION public.private_store_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_who uuid;
BEGIN
    IF auth.role() IS DISTINCT FROM 'authenticated' OR NEW.store_id IS NULL THEN RETURN NEW; END IF;
    v_who := CASE TG_TABLE_NAME WHEN 'orders' THEN NEW.buyer_id ELSE NEW.customer_id END;
    IF EXISTS (SELECT 1 FROM public.stores s WHERE s.id = NEW.store_id AND s.is_private AND s.owner_id IS DISTINCT FROM auth.uid())
       AND NOT EXISTS (SELECT 1 FROM public.store_clients c WHERE c.store_id = NEW.store_id AND c.profile_id = COALESCE(v_who, auth.uid()) AND c.status = 'approved') THEN
        RAISE EXCEPTION 'Esta loja é privada: só clientes aprovados pela loja podem pedir ou agendar.' USING ERRCODE = '42501', HINT = 'private_store';
    END IF;
    RETURN NEW;
END $$;
