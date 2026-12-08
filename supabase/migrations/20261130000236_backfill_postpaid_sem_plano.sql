-- Ninguém fica sem plano (08/12/2026): todo perfil que NÃO tem nenhum plano válido
-- (Pré-pago ou Pós-pago ativos e dentro do prazo) ganha o Pós-pago, do mesmo jeito que
-- um cadastro novo (20261130000235). Quem já tem Pré-pago válido não muda.
-- Idempotente: quem já ganhou o Pós-pago deixa de aparecer na consulta.
-- Rollback: supabase/rollbacks/backfill_postpaid_sem_plano_rollback.sql (só desfaz estas linhas).

INSERT INTO public.subscriptions (user_id, plan_id, status, source, current_period_end, granted_reason)
SELECT p.id, pos.id, 'active', 'postpaid', '2099-12-31T00:00:00.000Z'::timestamptz,
       'Pós-pago automático · sem plano válido em 08/12/2026'
FROM public.profiles p
CROSS JOIN (SELECT id FROM public.plans WHERE code = 'pos_pago' LIMIT 1) pos
WHERE NOT EXISTS (
    SELECT 1
    FROM public.subscriptions s
    JOIN public.plans pl ON pl.id = s.plan_id
    WHERE s.user_id = p.id
      AND pl.code IN ('pre_pago', 'pos_pago')
      AND s.status = 'active'
      AND (s.starts_at IS NULL OR s.starts_at <= now())
      AND s.current_period_end > now()
);
