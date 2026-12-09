-- Mantém só dois planos: Pré-pago e Pós-pago.
--
-- Decisão do dono (08/12/2026): os demais planos (Loja, Motorista, Prestador,
-- Recrutador, Combo, Beta, Motorista Beta) saem do catálogo. As assinaturas
-- ativas do plano Loja passam para o Pré-pago, que já concede os mesmos modos.
-- Nenhum pagamento real foi feito ainda (plan_revenue_ledger vazio), então a
-- migração não gera receita, comissão nem fundo. As linhas são mantidas para
-- auditoria. Quem sair do Pré-pago volta ao Pós-pago sozinho: is_postpaid_user()
-- já decide assim (Pós só quando não há Pré-pago vigente).
--
-- Bloqueio por falta de pagamento não é tocado aqui.
-- Rollback: supabase/rollbacks/keep_two_plans_rollback.sql

BEGIN;

DO $$
DECLARE
    v_pre uuid;
    v_loja uuid;
    v_moved integer;
    v_left integer;
BEGIN
    SELECT id INTO v_pre FROM public.plans WHERE code = 'pre_pago';
    SELECT id INTO v_loja FROM public.plans WHERE code = 'loja';

    IF v_pre IS NULL THEN
        RAISE EXCEPTION 'plano pre_pago não existe; abortando' USING ERRCODE = 'P0001';
    END IF;

    IF v_loja IS NOT NULL THEN
        UPDATE public.subscriptions
           SET plan_id = v_pre,
               granted_reason = COALESCE(granted_reason || ' · ', '')
                   || 'migrado do plano Loja (descontinuado) para o Pré-pago em 08/12/2026',
               updated_at = now()
         WHERE plan_id = v_loja;
        GET DIAGNOSTICS v_moved = ROW_COUNT;
        RAISE NOTICE 'assinaturas Loja migradas para Pré-pago: %', v_moved;
    END IF;

    -- Os demais planos que saem (Recrutador, Combo, Motorista, Prestador, Beta...)
    -- vão para o Pré-pago, decisão do dono (09/12/2026). Encontradas em produção: 2 assinaturas.
    UPDATE public.subscriptions s
       SET plan_id = v_pre,
           granted_reason = COALESCE(s.granted_reason || ' · ', '')
               || 'plano descontinuado (08/12/2026): migrado para o Pré-pago',
           updated_at = now()
      FROM public.plans p
     WHERE p.id = s.plan_id
       AND p.code NOT IN ('pre_pago', 'pos_pago');
    GET DIAGNOSTICS v_moved = ROW_COUNT;
    RAISE NOTICE 'outras assinaturas movidas para Pré-pago: %', v_moved;

        -- Nada pode ficar assinado num plano que sai.
    SELECT count(*) INTO v_left
      FROM public.subscriptions s
      JOIN public.plans p ON p.id = s.plan_id
     WHERE p.code NOT IN ('pre_pago', 'pos_pago');
    IF v_left > 0 THEN
        RAISE EXCEPTION 'ainda há % assinatura(s) em planos que saem', v_left
            USING ERRCODE = 'P0001';
    END IF;
END $$;

-- Código promocional ligado a um plano que sai: some junto (nada depende dele).
DELETE FROM public.plan_codes
 WHERE plan_id IN (SELECT id FROM public.plans WHERE code NOT IN ('pre_pago', 'pos_pago'));

-- Os planos que saem NÃO são apagados: têm histórico (grant_audit_logs, commissions),
-- que precisa continuar apontando para eles. Só saem do catálogo.
UPDATE public.plans
   SET is_active = false
 WHERE code NOT IN ('pre_pago', 'pos_pago');

-- Confere: exatamente dois planos ativos.
DO $$
DECLARE
    v_count integer;
BEGIN
    SELECT count(*) INTO v_count FROM public.plans WHERE is_active;
    IF v_count <> 2 THEN
        RAISE EXCEPTION 'esperado 2 planos ativos, encontrados %', v_count USING ERRCODE = 'P0001';
    END IF;
END $$;

COMMIT;
