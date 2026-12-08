-- iUser: leitura pública do programa de crédito (regras ativas, teto mensal e saque mínimo) — para a tela Convidados mostrar
-- quanto cada ação paga e o teto. Só configuração: nada de pessoa, saldo ou pedido.
-- Rollback: supabase/rollbacks/credit_program_public_rollback.sql
CREATE OR REPLACE FUNCTION public.get_credit_program()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT jsonb_build_object(
        'enabled', (SELECT enabled FROM public.credit_settings WHERE id = 1),
        'monthly_cap_cents', (SELECT monthly_cap_cents FROM public.credit_settings WHERE id = 1),
        'cashout_min_cents', (SELECT cashout_min_cents FROM public.credit_settings WHERE id = 1),
        'rules', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('code', r.code, 'label', r.label, 'amount_cents', r.amount_cents) ORDER BY r.sort_order)
              FROM public.credit_earning_rules r WHERE r.is_active
        ), '[]'::jsonb)
    );
$$;
REVOKE ALL ON FUNCTION public.get_credit_program() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_credit_program() TO anon, authenticated;
