-- Rollback de 20261130000246: tira o agendador do portão de crédito.
DO $$
BEGIN
  PERFORM cron.unschedule('credit-gate-tick')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'credit-gate-tick');
END $$;
DROP FUNCTION IF EXISTS public._credit_gate_tick();
