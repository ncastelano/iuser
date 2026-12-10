-- Saldo de crédito promocional saiu com a Lista B: my_rewards passa a mostrar 0 enquanto o resgate de recompensas está desativado.
CREATE OR REPLACE FUNCTION public.my_rewards()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
    SELECT CASE WHEN auth.uid() IS NULL THEN NULL ELSE jsonb_build_object(
        'promo_balance_cents', 0::bigint,
        'catalog', COALESCE((SELECT jsonb_agg(jsonb_build_object('code', r.code, 'kind', r.kind, 'name', r.name, 'description', r.description,
                              'icon', r.icon, 'color', r.color, 'value_cents', r.value_cents, 'cost_cents', r.cost_cents,
                              'stock_left', CASE WHEN r.stock IS NULL THEN NULL ELSE r.stock - r.stock_used END,
                              'valid_until', r.valid_until, 'requires_achievement', r.requires_achievement,
                              'requires_track', r.requires_track, 'requires_min_xp', r.requires_min_xp,
                              'redeemed', EXISTS (SELECT 1 FROM public.reward_redemptions x WHERE x.profile_id = auth.uid() AND x.reward_code = r.code AND x.status <> 'cancelled'))
                              ORDER BY r.sort_order)
                              FROM public.rewards r WHERE r.is_active), '[]'::jsonb),
        'history', COALESCE((SELECT jsonb_agg(jsonb_build_object('reward_code', x.reward_code, 'kind', x.kind, 'status', x.status, 'created_at', x.created_at)
                              ORDER BY x.created_at DESC)
                              FROM (SELECT * FROM public.reward_redemptions WHERE profile_id = auth.uid() ORDER BY created_at DESC LIMIT 30) x), '[]'::jsonb)
    ) END
$function$;
