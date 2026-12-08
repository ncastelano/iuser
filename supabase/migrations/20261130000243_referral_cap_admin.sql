-- O administrador geral edita o teto MENSAL de indicação (credit_settings.referral_monthly_cap_cents)
-- pelo painel Admin → Crédito promocional, em vez de SQL. Regras: mínimo R$ 1 e nunca menor que o teto
-- diário (senão o mensal não faria efeito). Cada mudança vai para admin_config_audit.
-- Rollback: supabase/rollbacks/referral_cap_admin_rollback.sql

CREATE OR REPLACE FUNCTION public.admin_credit_save_referral_cap(p_admin uuid, p_cents integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    old_cap integer;
    daily_cap integer;
BEGIN
    IF p_cents IS NULL OR p_cents < 100 THEN
        RAISE EXCEPTION 'O teto mensal de indicação é de pelo menos R$ 1' USING ERRCODE = '22023';
    END IF;
    SELECT referral_monthly_cap_cents, daily_cap_cents INTO old_cap, daily_cap
      FROM public.credit_settings WHERE id = 1 FOR UPDATE;
    IF p_cents < daily_cap THEN
        RAISE EXCEPTION 'O teto mensal (R$ %) não pode ser menor que o teto diário (R$ %)', to_char(p_cents / 100.0, 'FM999999990.00'), to_char(daily_cap / 100.0, 'FM999999990.00')
            USING ERRCODE = '22023';
    END IF;
    UPDATE public.credit_settings SET referral_monthly_cap_cents = p_cents, updated_at = now() WHERE id = 1;
    IF old_cap IS DISTINCT FROM p_cents THEN
        INSERT INTO public.admin_config_audit (scope, setting, old_value, new_value, changed_by)
        VALUES ('credit', 'referral_monthly_cap_cents', to_jsonb(old_cap), to_jsonb(p_cents), p_admin);
    END IF;
    RETURN jsonb_build_object('ok', true, 'referral_monthly_cap_cents', p_cents);
END
$$;
REVOKE ALL ON FUNCTION public.admin_credit_save_referral_cap(uuid, integer) FROM PUBLIC, anon, authenticated;
