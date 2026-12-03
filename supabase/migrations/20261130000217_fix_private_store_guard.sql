-- iUser — correção: a função de loja privada lia NEW.customer_id dentro de um CASE também para pedidos
-- (orders não tem essa coluna) e o banco recusava TODO pedido da loja com
-- "record new has no field customer_id". Agora cada tabela lê só o próprio campo.
-- Rollback: supabase/rollbacks/fix_private_store_guard_rollback.sql

CREATE OR REPLACE FUNCTION public.private_store_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_who uuid;
BEGIN
    IF auth.role() IS DISTINCT FROM 'authenticated' OR NEW.store_id IS NULL THEN RETURN NEW; END IF;   -- servidor/rotinas passam
    IF TG_TABLE_NAME = 'orders' THEN
        v_who := NEW.buyer_id;
    ELSE
        v_who := NEW.customer_id;
    END IF;
    IF EXISTS (SELECT 1 FROM public.stores s WHERE s.id = NEW.store_id AND s.is_private AND s.owner_id IS DISTINCT FROM auth.uid())
       AND NOT EXISTS (SELECT 1 FROM public.store_clients c WHERE c.store_id = NEW.store_id AND c.profile_id = COALESCE(v_who, auth.uid()) AND c.status = 'approved') THEN
        RAISE EXCEPTION 'Esta loja é privada: só clientes aprovados pela loja podem pedir ou agendar.' USING ERRCODE = '42501', HINT = 'private_store';
    END IF;
    RETURN NEW;
END $$;
