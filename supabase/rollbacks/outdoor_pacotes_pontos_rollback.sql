-- Desfaz 20261130000160_outdoor_pacotes_pontos.sql: volta o Outdoor, a compra e a confirmação às versões da 20261130000151.
-- Os pontos já comprados ficam guardados na tabela (só deixam de contar). Os pesos de venda voltam aos de antes.
DROP FUNCTION IF EXISTS public.get_outdoor(text, integer);
CREATE OR REPLACE FUNCTION public.get_outdoor(p_kind text, p_limit integer DEFAULT 12)
RETURNS TABLE(id uuid, slug text, owner_slug text, name text, image text, points integer, rank integer, level integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    WITH base AS (
        SELECT x.* FROM public._get_outdoor_all(p_kind, 200) x WHERE NOT public._private_hidden(x.id)
    ),
    pts AS (
        SELECT b.id AS pid, b.slug AS pslug, b.owner_slug AS powner, b.name AS pname, b.image AS pimage, b.level AS plevel,
               round(b.points * public._outdoor_multiplier(p_kind, b.id))::integer AS ppoints
          FROM base b
    )
    SELECT pid, pslug, powner, pname, pimage, ppoints,
           (row_number() OVER (ORDER BY ppoints DESC, pid))::integer, plevel
      FROM pts
     WHERE ppoints > 0
     ORDER BY ppoints DESC, pid
     LIMIT greatest(1, least(coalesce(p_limit, 12), 200))
$$;
REVOKE ALL ON FUNCTION public.get_outdoor(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_outdoor(text, integer) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.purchase_create_multiplier(p_kind text, p_period text, p_subject uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_me uuid := auth.uid(); v_price public.outdoor_multiplier_prices%ROWTYPE; v_id uuid;
BEGIN
    IF v_me IS NULL THEN RAISE EXCEPTION 'Entre na sua conta.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO v_price FROM public.outdoor_multiplier_prices WHERE outdoor_kind = p_kind AND period = p_period;
    IF NOT FOUND THEN RAISE EXCEPTION 'Esse multiplicador não existe.' USING ERRCODE = '22023', HINT = 'purchase_unknown'; END IF;
    IF NOT public._subject_belongs_to(p_kind, p_subject, v_me) THEN
        RAISE EXCEPTION 'Esse item não é seu.' USING ERRCODE = '42501', HINT = 'purchase_not_owner';
    END IF;
    INSERT INTO public.purchases (buyer_id, kind, outdoor_kind, period, subject_id, amount_cents)
    VALUES (v_me, 'multiplier', p_kind, p_period, p_subject, v_price.amount_cents)
    RETURNING id INTO v_id;
    RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.purchase_create_multiplier(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.purchase_create_multiplier(text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.purchase_fulfill(p_purchase uuid, p_asaas_payment text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_p public.purchases%ROWTYPE; v_price public.outdoor_multiplier_prices%ROWTYPE; v_start timestamptz; v_end timestamptz; v_len interval;
BEGIN
    IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Só o serviço.' USING ERRCODE = '42501'; END IF;
    SELECT * INTO v_p FROM public.purchases WHERE id = p_purchase FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Compra não encontrada.' USING ERRCODE = '22023'; END IF;
    IF v_p.status = 'paid' THEN RETURN false; END IF;
    SELECT * INTO v_price FROM public.outdoor_multiplier_prices WHERE outdoor_kind = v_p.outdoor_kind AND period = v_p.period;
    v_len := CASE v_p.period WHEN 'day' THEN interval '1 day' WHEN 'week' THEN interval '7 days' ELSE interval '1 month' END;
    -- o período começa quando o anterior deste item termina (comprar de novo estende, não sobrepõe)
    SELECT greatest(now(), coalesce(max(ends_at), now())) INTO v_start FROM public.outdoor_multipliers
     WHERE outdoor_kind = v_p.outdoor_kind AND subject_id = v_p.subject_id;
    v_end := v_start + v_len;
    INSERT INTO public.outdoor_multipliers (buyer_id, outdoor_kind, subject_id, multiplier, starts_at, ends_at, purchase_id)
    VALUES (v_p.buyer_id, v_p.outdoor_kind, v_p.subject_id, v_price.multiplier, v_start, v_end, v_p.id);
    UPDATE public.purchases SET status = 'paid', paid_at = now(), asaas_payment_id = coalesce(asaas_payment_id, p_asaas_payment) WHERE id = p_purchase;
    RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.purchase_fulfill(uuid, text) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.get_outdoor_page(text, integer, integer);
DROP FUNCTION IF EXISTS public._outdoor_subjects(text);
DROP FUNCTION IF EXISTS public.outdoor_ad_reward(text, uuid);
DROP FUNCTION IF EXISTS public.purchase_create_points(text, text, uuid);
DROP FUNCTION IF EXISTS public._outdoor_subject_live(text, uuid);
UPDATE public.outdoor_rules SET weight = 3 WHERE kind = 'lojas' AND signal = 'sales';
UPDATE public.outdoor_rules SET weight = 2 WHERE kind = 'lojas' AND signal = 'customers';
-- (os pesos de produtos/digitais/serviços: confira em Admin → Pontuação e volte aos valores anteriores se precisar)
SELECT public.refresh_outdoor_scores();
