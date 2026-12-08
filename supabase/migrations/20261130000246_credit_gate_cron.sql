-- Agendador do saldo do Asaas (portão das missões de crédito). Substitui o cron da Vercel,
-- que o plano Hobby não aceita a cada 30 minutos. O pg_cron chama a rota
-- /api/internal/credit-gate com o segredo guardado no Vault.
-- Segredos no Vault (cadastrar UMA vez, no Supabase, com o mesmo valor do CRON_SECRET da Vercel):
--   cron_secret   = o CRON_SECRET (16+ caracteres)
--   app_base_url  = https://www.iuser.com.br  (staging: a URL do app de teste)
-- Sem um dos dois, o job não chama nada (falha fechada: as missões seguem fechadas).

CREATE OR REPLACE FUNCTION public._credit_gate_tick()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, vault
AS $$
DECLARE
  v_secret text;
  v_base text;
BEGIN
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'cron_secret';
  SELECT decrypted_secret INTO v_base FROM vault.decrypted_secrets WHERE name = 'app_base_url';
  IF v_secret IS NULL OR length(v_secret) < 16 OR v_base IS NULL OR v_base !~ '^https://' THEN
    RETURN;
  END IF;
  PERFORM net.http_get(
    url := rtrim(v_base, '/') || '/api/internal/credit-gate',
    headers := jsonb_build_object('Authorization', 'Bearer ' || v_secret)
  );
END;
$$;

REVOKE ALL ON FUNCTION public._credit_gate_tick() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  PERFORM cron.unschedule('credit-gate-tick')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'credit-gate-tick');
  PERFORM cron.schedule('credit-gate-tick', '*/30 * * * *', 'SELECT public._credit_gate_tick()');
END $$;
