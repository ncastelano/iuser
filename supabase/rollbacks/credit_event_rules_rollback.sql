-- Rollback da 20261130000247 (regras de crédito por ação).
DROP TRIGGER IF EXISTS trg_credit_on_flash_like ON public.flash_likes;
DROP TRIGGER IF EXISTS trg_credit_on_flash_comment ON public.flash_comments;
DROP TRIGGER IF EXISTS trg_credit_on_follow ON public.follows;
DROP TRIGGER IF EXISTS trg_credit_on_product_review ON public.product_reviews;
DROP TRIGGER IF EXISTS trg_credit_on_ride_review ON public.ride_reviews;
DROP FUNCTION IF EXISTS public._credit_on_flash_like();
DROP FUNCTION IF EXISTS public._credit_on_flash_comment();
DROP FUNCTION IF EXISTS public._credit_on_follow();
DROP FUNCTION IF EXISTS public._credit_on_product_review();
DROP FUNCTION IF EXISTS public._credit_on_ride_review();
-- _credit_on_ride_completed volta à versão da 20261130000227 (só o cliente novo, sem a regra corrida_concluida)
CREATE OR REPLACE FUNCTION public._credit_on_ride_completed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF NEW.requester_id IS NULL THEN RETURN NEW; END IF;
    PERFORM public._credit_customer_activity(NEW.requester_id, NEW.driver_id,
        COALESCE(NEW.agreed_price, NEW.offered_price), NEW.id::text, now());
    RETURN NEW;
END
$$;
-- As regras ficam (sem uso, sem efeito). Para tirar: DELETE FROM credit_earning_rules WHERE code IN ('curtir_flash','comentar_flash','seguir_pessoa','avaliar_compra','corrida_concluida','avaliacao_5_estrelas') AND NOT EXISTS (SELECT 1 FROM promo_credit_ledger WHERE ref LIKE 'earn:' || code || ':%');
