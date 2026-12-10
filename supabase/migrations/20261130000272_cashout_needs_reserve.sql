-- Saque por Pix: um nível só fica sacável se o orçamento dele estiver completo E a reserva dele não estiver negativa.
-- Assim, missões pagas além das vendas de plano que as cobrem não viram saque (decisão 10/12/2026).
CREATE OR REPLACE FUNCTION public._gam_cashable_levels(p_profile uuid)
RETURNS integer[]
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
    SELECT COALESCE(array_agg(l.level ORDER BY l.level), ARRAY[]::integer[])
      FROM public.gamification_levels l
     WHERE public._gam_money(p_profile, l.level) >= l.budget_cents
       AND public._gam_reserve(p_profile, l.level) >= 0
       AND NOT EXISTS (SELECT 1 FROM public.gamification_level_payouts p WHERE p.profile_id = p_profile AND p.level = l.level)
$function$;
