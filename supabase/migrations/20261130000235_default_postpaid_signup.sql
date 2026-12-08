-- Quem entra no iUser começa no Pós-pago (regra global, 08/12/2026).
-- Antes só as contas antigas (backfill) e as compras ganhavam a assinatura pos_pago:
-- quem se cadastrava ficava "sem plano" no painel. Agora cada perfil novo recebe
-- a assinatura pos_pago no mesmo formato do backfill (vale até 2099; cobra só o uso).
-- Pré-pago continua por compra, e o Pós-pago volta a valer sozinho quando o Pré-pago acaba
-- (is_postpaid_user). Rollback: supabase/rollbacks/default_postpaid_signup_rollback.sql

CREATE OR REPLACE FUNCTION public._default_postpaid_on_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.subscriptions (user_id, plan_id, status, source, current_period_end)
    SELECT NEW.id, pl.id, 'active', 'postpaid', '2099-12-31T00:00:00.000Z'::timestamptz
    FROM public.plans pl
    WHERE pl.code = 'pos_pago'
      AND NOT EXISTS (
          SELECT 1 FROM public.subscriptions s
          WHERE s.user_id = NEW.id AND s.status IN ('pending', 'active')
      )
    LIMIT 1;
    RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public._default_postpaid_on_signup() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS profiles_default_postpaid ON public.profiles;
CREATE TRIGGER profiles_default_postpaid
    AFTER INSERT ON public.profiles
    FOR EACH ROW EXECUTE FUNCTION public._default_postpaid_on_signup();
