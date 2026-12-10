-- Volta o saque ao critério anterior (só orçamento completo), sem exigir reserva.
CREATE OR REPLACE FUNCTION public._gam_cashable_levels(p_profile uuid)
RETURNS integer[]
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT COALESCE(array_agg(l.level ORDER BY l.level), ARRAY[]::integer[])
      FROM public.gamification_levels l
     WHERE public._gam_money(p_profile, l.level) >= l.budget_cents
       AND NOT EXISTS (SELECT 1 FROM public.gamification_level_payouts p WHERE p.profile_id = p_profile AND p.level = l.level)
$function$;
