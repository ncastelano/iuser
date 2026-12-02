-- Rollback da migration 20261130000210 (volta a cobrança de cadastro, R$ 0,50 no Pós-pago).
begin;
CREATE OR REPLACE FUNCTION public.accrue_postpaid_product_fee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_owner uuid; v_type text;
BEGIN
    IF NEW.store_id IS NOT NULL THEN
        SELECT owner_id INTO v_owner FROM public.stores WHERE id = NEW.store_id;
    ELSE
        v_owner := NEW.owner_id;
    END IF;
    v_type := CASE NEW.listing_type WHEN 'publication' THEN 'publication_fee' WHEN 'service_offer' THEN 'service_listing_fee' ELSE 'product_fee' END;
    IF v_owner IS NOT NULL AND public.is_postpaid_user(v_owner) THEN
        INSERT INTO public.driver_postpaid_charges (driver_id, product_id, type, amount)
        VALUES (v_owner, NEW.id, v_type, COALESCE((SELECT postpaid_price FROM public.service_pricing WHERE service_type = v_type), 0.50))
        ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
END; $$;
CREATE OR REPLACE FUNCTION public.accrue_postpaid_rental_fee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
    IF public.is_postpaid_user(NEW.owner_id) THEN
        INSERT INTO public.driver_postpaid_charges (driver_id, rental_listing_id, type, amount)
        VALUES (NEW.owner_id, NEW.id, 'rental_listing_fee', COALESCE((SELECT postpaid_price FROM public.service_pricing WHERE service_type = 'rental_listing_fee'), 0.50))
        ON CONFLICT DO NOTHING;
    END IF;
    RETURN NEW;
END; $$;
commit;
