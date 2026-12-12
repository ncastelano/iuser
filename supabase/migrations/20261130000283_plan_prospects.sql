-- Possíveis compradores do plano: as pessoas que a conta trouxe (indicados diretos) e que ainda não têm
-- plano pago ativo. As mais perto de pagar vêm primeiro: as que mais usam o iUser (pedidos pagos,
-- corridas concluídas e serviços agendados). Devolve o total e até 3 pessoas (nome, foto e @).
-- Só lê dados públicos; quem chama só vê a própria lista.
CREATE OR REPLACE FUNCTION public.get_plan_prospects()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_uid uuid := auth.uid();
    v_total integer := 0;
    v_pessoas jsonb := '[]'::jsonb;
BEGIN
    IF v_uid IS NULL THEN
        RETURN jsonb_build_object('total', 0, 'pessoas', v_pessoas);
    END IF;

    SELECT COUNT(*) INTO v_total
    FROM public.profiles p
    WHERE p.upline_id = v_uid
      AND NOT EXISTS (
          SELECT 1 FROM public.subscriptions s
          WHERE s.user_id = p.id AND s.status = 'active'
            AND (s.current_period_end IS NULL OR s.current_period_end > now()));

    SELECT COALESCE(jsonb_agg(x), '[]'::jsonb) INTO v_pessoas
    FROM (
        SELECT p.name, p.avatar_url, p."profileSlug"
        FROM public.profiles p
        WHERE p.upline_id = v_uid
          AND NOT EXISTS (
              SELECT 1 FROM public.subscriptions s
              WHERE s.user_id = p.id AND s.status = 'active'
                AND (s.current_period_end IS NULL OR s.current_period_end > now()))
        ORDER BY (
            (SELECT COUNT(*) FROM public.orders o WHERE o.buyer_id = p.id AND o.status = 'paid')
          + (SELECT COUNT(*) FROM public.ride_requests r WHERE r.requester_id = p.id AND r.status = 'completed')
          + (SELECT COUNT(*) FROM public.appointments a WHERE a.customer_id = p.id AND a.status = 'completed')
        ) DESC, p.created_at DESC
        LIMIT 3
    ) x;

    RETURN jsonb_build_object('total', v_total, 'pessoas', v_pessoas);
END
$function$;

REVOKE ALL ON FUNCTION public.get_plan_prospects() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_plan_prospects() TO authenticated;
