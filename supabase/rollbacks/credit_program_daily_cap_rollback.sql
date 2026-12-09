-- Rollback de 20261130000241: volta get_credit_program sem daily_cap_cents.
CREATE OR REPLACE FUNCTION public.get_credit_program()
RETURNS jsonb
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT jsonb_build_object(
        'enabled', (SELECT enabled FROM public.credit_settings WHERE id = 1),
        'monthly_cap_cents', (SELECT monthly_cap_cents FROM public.credit_settings WHERE id = 1),
        'cashout_min_cents', (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1),
        'rules', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('code', r.code, 'label', r.label, 'amount_cents', r.amount_cents) ORDER BY r.sort_order)
              FROM public.credit_earning_rules r WHERE r.is_active
        ), '[]'::jsonb)
    );
$function$;
