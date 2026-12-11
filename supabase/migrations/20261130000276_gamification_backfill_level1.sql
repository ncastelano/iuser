-- Correção retroativa: paga, pelas regras da especificação (nível 1), as missões de dinheiro já concluídas
-- antes de o gatilho de cada ação existir. Uma vez por pessoa e por regra; a função de
-- concessão já recusa missão repetida no mesmo nível (idempotente: rodar de novo não paga de novo).
-- Alinha o catálogo do nível 1 à especificação: sem primeira compra e cadastro de loja a R$ 20,00
-- (o total do nível 1 passa a fechar em R$ 100,00). Idempotente.
UPDATE public.gamification_missions SET is_active = false WHERE level = 1 AND code = 'primeira_compra';
UPDATE public.gamification_missions SET value_cents = 2000 WHERE level = 1 AND code = 'cadastro_loja';

DO $$
DECLARE
    r record;
    v_res jsonb;
    v_pagas int := 0;
BEGIN
    FOR r IN
        SELECT owner_id AS p, 'cadastro_loja'::text AS rule, 'store:' || (array_agg(id ORDER BY created_at))[1]::text AS ref
        FROM stores WHERE owner_id IS NOT NULL GROUP BY owner_id
        UNION ALL
        SELECT driver_id, 'cadastro_motorista', 'veh:' || (array_agg(id ORDER BY id))[1]::text
        FROM driver_vehicles WHERE driver_id IS NOT NULL GROUP BY driver_id
        UNION ALL
        SELECT author_id, 'publicar_flash', 'flash:' || (array_agg(id ORDER BY created_at))[1]::text
        FROM flashes WHERE author_id IS NOT NULL GROUP BY author_id
        UNION ALL
        SELECT profile_id, 'curtir_flash', 'like:' || (array_agg(flash_id ORDER BY created_at))[1]::text
        FROM flash_likes WHERE profile_id IS NOT NULL GROUP BY profile_id
        UNION ALL
        SELECT author_id, 'comentar_flash', 'com:' || (array_agg(id ORDER BY created_at))[1]::text
        FROM flash_comments WHERE author_id IS NOT NULL GROUP BY author_id
        UNION ALL
        SELECT requester_id, 'corrida_concluida', 'corrida:' || (array_agg(id ORDER BY created_at))[1]::text
        FROM ride_requests WHERE status = 'completed' AND requester_id IS NOT NULL GROUP BY requester_id
    LOOP
        BEGIN
            v_res := public.grant_promo_earning(r.p, r.rule, r.ref);
            IF COALESCE((v_res ->> 'granted')::boolean, false) THEN
                v_pagas := v_pagas + 1;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            RAISE WARNING 'backfill %: pessoa % falhou: %', r.rule, r.p, SQLERRM;
        END;
    END LOOP;
    RAISE NOTICE 'backfill nivel 1: % missoes pagas retroativamente', v_pagas;
END $$;
