-- =====================================================================
-- BUZINA cobrada + MULTIPLICADORES DO OUTDOOR + COMPRAS (cartão e Pix pelo Asaas) — 28/11/2026
--
-- · Buzina (aviso para a plataforma): R$ 15 no pós-pago (vira cobrança na conta da loja, como as outras taxas).
--   No pré-pago não cobra. Limite: 1 por dia, igual para loja e administrador.
-- · Multiplicadores do Outdoor: cada Outdoor vende os seus (pessoas, lojas, produtos, motoristas, serviços, digitais,
--   imóveis). Quem compra multiplica os pontos do PRÓPRIO item naquele Outdoor, por um período (1 dia, 1 semana, 1 mês).
--   Preço e multiplicador ficam em outdoor_multiplier_prices (editável). Nunca empilha: vale o maior multiplicador ativo.
-- · Compras (purchases): o app cria a cobrança no Asaas (Pix ou cartão, na fatura do Asaas) e o webhook confirma.
--   A confirmação é idempotente (purchase_fulfill). O iUser recebe o valor todo; a taxa do Asaas é descontada pelo Asaas.
-- Rollback: supabase/rollbacks/buzina_multiplicadores_rollback.sql
-- =====================================================================

-- ---------------------------------------------------------------- buzina: preço no pós-pago
ALTER TABLE public.service_pricing DROP CONSTRAINT IF EXISTS service_pricing_service_type_check;
ALTER TABLE public.service_pricing ADD CONSTRAINT service_pricing_service_type_check
    CHECK (service_type IN ('ride_fee', 'service_fee', 'order_fee', 'in_person_fee', 'product_fee', 'publication_fee', 'service_listing_fee',
                            'schedule_activation_fee', 'appointment_fee', 'whatsapp_bot_message_fee', 'whatsapp_bot_message_fee_postpaid', 'rental_listing_fee', 'club_payment_fee', 'buzina'));
INSERT INTO public.service_pricing (service_type, label, base_price, postpaid_price)
VALUES ('buzina', 'Buzina (aviso para a plataforma)', 15, 15) ON CONFLICT (service_type) DO NOTHING;

ALTER TABLE public.driver_postpaid_charges ADD COLUMN IF NOT EXISTS campaign_id uuid REFERENCES public.push_campaigns(id) ON DELETE SET NULL;
ALTER TABLE public.driver_postpaid_charges DROP CONSTRAINT IF EXISTS driver_postpaid_charges_type_check;
ALTER TABLE public.driver_postpaid_charges ADD CONSTRAINT driver_postpaid_charges_type_check
    CHECK (type IN ('ride_fee', 'service_fee', 'order_fee', 'in_person_fee', 'product_fee', 'publication_fee', 'service_listing_fee',
                    'schedule_activation_fee', 'appointment_fee', 'whatsapp_bot_message_fee', 'rental_listing_fee', 'club_payment_fee', 'payment', 'buzina'));
CREATE UNIQUE INDEX IF NOT EXISTS driver_postpaid_buzina_dedupe_idx ON public.driver_postpaid_charges (campaign_id) WHERE type = 'buzina';

-- criar aviso: agora com a cobrança da buzina no pós-pago
CREATE OR REPLACE FUNCTION public.campaign_create(p_title text, p_body text, p_url text, p_audience text, p_store uuid, p_ids uuid[] DEFAULT '{}', p_creator uuid DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_me uuid := auth.uid(); v_id uuid; v_n integer; v_cfg public.campaign_settings%ROWTYPE; v_day integer;
    v_max integer;
BEGIN
    SELECT * INTO v_cfg FROM public.campaign_settings WHERE id = true;
    PERFORM public._campaign_check_sender(p_audience, p_store, coalesce(p_ids, '{}'));
    IF auth.role() = 'service_role' THEN
        v_max := v_cfg.admin_max_recipients;
        v_me := p_creator; -- o administrador (quem criou) vem da rota, já conferido pelo login
        IF v_me IS NULL THEN RAISE EXCEPTION 'Quem criou o aviso é obrigatório.' USING ERRCODE = '22023'; END IF;
        IF p_store IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.stores WHERE id = p_store) THEN
            RAISE EXCEPTION 'Loja não encontrada.' USING ERRCODE = '22023';
        END IF;
    ELSE
        v_max := v_cfg.store_max_recipients;
    END IF;
    -- o limite da buzina vale igual para loja e administrador: 1 por remetente por dia (sem flood)
    SELECT count(*) INTO v_day FROM public.push_campaigns
     WHERE created_at > now() - interval '24 hours'
       AND ((p_store IS NOT NULL AND store_id = p_store) OR (p_store IS NULL AND store_id IS NULL AND created_by = v_me));
    IF v_day >= v_cfg.store_per_day THEN
        RAISE EXCEPTION 'Já foi tocada a buzina de hoje. Limite: % por dia.', v_cfg.store_per_day USING ERRCODE = '22023', HINT = 'campaign_daily_limit';
    END IF;
    IF char_length(btrim(coalesce(p_title, ''))) NOT BETWEEN 2 AND 80 THEN
        RAISE EXCEPTION 'Título: de 2 a 80 letras.' USING ERRCODE = '22023', HINT = 'campaign_title';
    END IF;
    IF char_length(btrim(coalesce(p_body, ''))) NOT BETWEEN 1 AND 240 THEN
        RAISE EXCEPTION 'Texto: até 240 letras.' USING ERRCODE = '22023', HINT = 'campaign_body';
    END IF;
    IF coalesce(p_url, '') !~ '^/[^/]' OR char_length(p_url) > 300 THEN
        RAISE EXCEPTION 'O link tem que ser uma página do iUser (começa com /).' USING ERRCODE = '22023', HINT = 'campaign_url';
    END IF;

    SELECT count(*) INTO v_n FROM public._campaign_audience(p_audience, p_store, coalesce(p_ids, '{}'));
    IF v_n = 0 THEN
        RAISE EXCEPTION 'Ninguém vai receber esse aviso (ninguém ligou Ofertas ou não tem o aviso no aparelho).' USING ERRCODE = '22023', HINT = 'campaign_empty';
    END IF;
    IF v_n > v_max THEN
        RAISE EXCEPTION 'Esse público passa do limite de % pessoas por aviso.', v_max USING ERRCODE = '22023', HINT = 'campaign_too_big';
    END IF;

    INSERT INTO public.push_campaigns (created_by, store_id, title, body, url, audience, audience_ids, recipients)
    VALUES (v_me, p_store, btrim(p_title), btrim(p_body), p_url, p_audience, coalesce(p_ids, '{}'), v_n)
    RETURNING id INTO v_id;
    INSERT INTO public.push_campaign_queue (campaign_id, profile_id)
    SELECT v_id, x FROM public._campaign_audience(p_audience, p_store, coalesce(p_ids, '{}')) x;
    -- buzina no pós-pago: R$ 15 entram na conta da loja (mesmo mecanismo das outras taxas); no pré-pago não cobra
    IF p_store IS NOT NULL AND public.is_postpaid_user((SELECT owner_id FROM public.stores WHERE id = p_store)) THEN
        IF public.get_driver_postpaid_debt((SELECT owner_id FROM public.stores WHERE id = p_store)) >= public.get_postpaid_debt_limit() THEN
            RAISE EXCEPTION 'A conta pós-pago desta loja está no limite. Quite a dívida para tocar a buzina.' USING ERRCODE = '22023', HINT = 'campaign_postpaid_limit';
        END IF;
        INSERT INTO public.driver_postpaid_charges (driver_id, store_id, campaign_id, type, amount)
        VALUES ((SELECT owner_id FROM public.stores WHERE id = p_store), p_store, v_id, 'buzina',
                (SELECT postpaid_price FROM public.service_pricing WHERE service_type = 'buzina'));
    END IF;
    RETURN v_id;
END $$;


-- ---------------------------------------------------------------- multiplicadores do Outdoor (preço editável)
CREATE TABLE IF NOT EXISTS public.outdoor_multiplier_prices (
    outdoor_kind text NOT NULL CHECK (outdoor_kind IN ('pessoas','lojas','produtos','servicos','digitais','imoveis','motoristas')),
    period text NOT NULL CHECK (period IN ('day','week','month')),
    amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 100 AND 1000000),
    multiplier numeric(4,2) NOT NULL DEFAULT 2 CHECK (multiplier BETWEEN 1.5 AND 10),
    PRIMARY KEY (outdoor_kind, period)
);
ALTER TABLE public.outdoor_multiplier_prices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.outdoor_multiplier_prices FROM anon, authenticated;
GRANT SELECT ON public.outdoor_multiplier_prices TO anon, authenticated;
DROP POLICY IF EXISTS "Todos veem os preços dos multiplicadores" ON public.outdoor_multiplier_prices;
CREATE POLICY "Todos veem os preços dos multiplicadores" ON public.outdoor_multiplier_prices FOR SELECT TO anon, authenticated USING (true);

INSERT INTO public.outdoor_multiplier_prices (outdoor_kind, period, amount_cents, multiplier)
SELECT k, p.period, p.cents, 2
  FROM unnest(ARRAY['pessoas','lojas','produtos','servicos','digitais','imoveis','motoristas']) AS k
 CROSS JOIN (VALUES ('day', 500), ('week', 1500), ('month', 4000)) AS p(period, cents)
ON CONFLICT (outdoor_kind, period) DO NOTHING;

-- quem comprou, em que item, em que Outdoor, até quando
CREATE TABLE IF NOT EXISTS public.outdoor_multipliers (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    outdoor_kind text NOT NULL,
    subject_id uuid NOT NULL,
    multiplier numeric(4,2) NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    purchase_id uuid,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS outdoor_multipliers_subject_idx ON public.outdoor_multipliers (outdoor_kind, subject_id, ends_at);
ALTER TABLE public.outdoor_multipliers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.outdoor_multipliers FROM anon, authenticated;
GRANT SELECT ON public.outdoor_multipliers TO authenticated;
DROP POLICY IF EXISTS "Quem comprou vê os próprios multiplicadores" ON public.outdoor_multipliers;
CREATE POLICY "Quem comprou vê os próprios multiplicadores" ON public.outdoor_multipliers FOR SELECT TO authenticated
    USING (buyer_id = auth.uid());

-- o maior multiplicador ativo do item naquele Outdoor (1 quando não tem nenhum)
CREATE OR REPLACE FUNCTION public._outdoor_multiplier(p_kind text, p_subject uuid)
RETURNS numeric LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT coalesce(max(m.multiplier), 1) FROM public.outdoor_multipliers m
     WHERE m.outdoor_kind = p_kind AND m.subject_id = p_subject AND now() BETWEEN m.starts_at AND m.ends_at
$$;
REVOKE ALL ON FUNCTION public._outdoor_multiplier(text, uuid) FROM PUBLIC, anon, authenticated;

-- o Outdoor agora aplica o multiplicador e reordena (mesma assinatura de antes)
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

-- ---------------------------------------------------------------- compras
CREATE TABLE IF NOT EXISTS public.purchases (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    buyer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    kind text NOT NULL CHECK (kind IN ('multiplier')),
    outdoor_kind text,
    period text,
    subject_id uuid,
    amount_cents integer NOT NULL CHECK (amount_cents > 0),
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','cancelled')),
    asaas_payment_id text UNIQUE,
    invoice_url text,
    created_at timestamptz NOT NULL DEFAULT now(),
    paid_at timestamptz
);
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.purchases FROM anon, authenticated;
GRANT SELECT ON public.purchases TO authenticated;
DROP POLICY IF EXISTS "Quem comprou vê a própria compra" ON public.purchases;
CREATE POLICY "Quem comprou vê a própria compra" ON public.purchases FOR SELECT TO authenticated
    USING (buyer_id = auth.uid());

-- o item é da pessoa que compra (conferido no banco, não no app)
CREATE OR REPLACE FUNCTION public._subject_belongs_to(p_kind text, p_subject uuid, p_buyer uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT CASE p_kind
        WHEN 'pessoas' THEN p_subject = p_buyer
        WHEN 'motoristas' THEN p_subject = p_buyer
        WHEN 'lojas' THEN EXISTS (SELECT 1 FROM public.stores s WHERE s.id = p_subject AND s.owner_id = p_buyer)
        WHEN 'produtos' THEN EXISTS (SELECT 1 FROM public.products x WHERE x.id = p_subject AND x.owner_id = p_buyer AND x.type = 'physical')
        WHEN 'servicos' THEN EXISTS (SELECT 1 FROM public.products x WHERE x.id = p_subject AND x.owner_id = p_buyer AND x.type = 'service')
        WHEN 'digitais' THEN EXISTS (SELECT 1 FROM public.products x WHERE x.id = p_subject AND x.owner_id = p_buyer AND x.type = 'digital')
        WHEN 'imoveis' THEN EXISTS (SELECT 1 FROM public.rental_listings r WHERE r.id = p_subject AND r.owner_id = p_buyer)
        ELSE false END
$$;
REVOKE ALL ON FUNCTION public._subject_belongs_to(text, uuid, uuid) FROM PUBLIC, anon, authenticated;

-- cria a compra (a rota do servidor chama com a pessoa logada); devolve o id para cobrar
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

-- confirma o pagamento (webhook): ativa o multiplicador. Idempotente: pagar de novo não ativa outra vez.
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

-- a pessoa vê o que pode comprar e quanto custa (público)
CREATE OR REPLACE FUNCTION public.get_multiplier_prices()
RETURNS SETOF public.outdoor_multiplier_prices LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT * FROM public.outdoor_multiplier_prices ORDER BY outdoor_kind, period
$$;
REVOKE ALL ON FUNCTION public.get_multiplier_prices() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_multiplier_prices() TO anon, authenticated;
