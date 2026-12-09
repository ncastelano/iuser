-- Cenários das regras de crédito por ação (20261130000247). Roda numa transação que termina em ROLLBACK.
-- Só LOCAL: docker exec -i supabase_db_iuser-local psql -U postgres -d postgres -f supabase/tests/credit_event_rules_scenarios.sql
BEGIN;
-- Só no teste (desfeito no ROLLBACK): abre o portão de crédito para medir as regras.
UPDATE public.credit_settings SET missions_min_paid_plans = 0, asaas_balance_cents = 1000000, asaas_balance_at = now() WHERE id = 1;
INSERT INTO public.reward_budget_entries (period, kind, amount_cents, ref, note) VALUES (to_char(now(), 'YYYY-MM'), 'credit', 1000000, 'teste-crédito-por-ação', 'orçamento só do teste');
DO $$
DECLARE a uuid; b uuid; c uuid; d uuid; n int; fl uuid;
BEGIN
  SELECT id INTO a FROM profiles WHERE "profileSlug" = 'cliente-teste';
  SELECT id INTO b FROM profiles WHERE "profileSlug" = 'admin-teste';
  SELECT id INTO c FROM profiles WHERE id NOT IN (a, b) ORDER BY created_at LIMIT 1;
  SELECT id INTO d FROM profiles WHERE id NOT IN (a, b, c) ORDER BY created_at LIMIT 1;
  IF a IS NULL OR b IS NULL OR c IS NULL OR d IS NULL THEN RAISE EXCEPTION 'faltam perfis de teste'; END IF;
  DELETE FROM follows WHERE follower_id = a;  -- só no teste (ROLLBACK)

  -- 1) Seguir paga 1 centavo uma vez por alvo
  INSERT INTO follows (follower_id, following_id) VALUES (a, b);
  SELECT count(*) INTO n FROM promo_credit_ledger WHERE ref LIKE 'earn:seguir_pessoa:' || a::text || ':%';
  IF n <> 1 THEN RAISE EXCEPTION 'cenário 1 falhou: esperava 1 lançamento de seguir, veio %', n; END IF;

  -- 2) Seguir a si mesmo não paga
  BEGIN
    INSERT INTO follows (follower_id, following_id) VALUES (a, a);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  SELECT count(*) INTO n FROM promo_credit_ledger WHERE ref LIKE 'earn:seguir_pessoa:' || a::text || ':' || a::text || '%';
  IF n <> 0 THEN RAISE EXCEPTION 'cenário 2 falhou: seguir a si mesmo pagou'; END IF;

  -- 3) Limite diário da regra: a 4ª seguida do dia não paga
  INSERT INTO follows (follower_id, following_id) VALUES (a, c);
  INSERT INTO follows (follower_id, following_id) VALUES (a, d);
  INSERT INTO follows (follower_id, following_id) SELECT a, p.id FROM profiles p WHERE p.id NOT IN (a, b, c, d) ORDER BY created_at LIMIT 1;
  SELECT count(*) INTO n FROM promo_credit_ledger WHERE ref LIKE 'earn:seguir_pessoa:' || a::text || ':%' AND created_at::date = now()::date;
  IF n > 3 THEN RAISE EXCEPTION 'cenário 3 falhou: passou do limite diário (%)', n; END IF;

  -- 4) Curtir o próprio flash não paga; curtir o de outra pessoa paga
  INSERT INTO flashes (author_id, content) VALUES (b, 'teste crédito') RETURNING id INTO fl;
  INSERT INTO flash_likes (flash_id, profile_id) VALUES (fl, b);
  SELECT count(*) INTO n FROM promo_credit_ledger WHERE ref = 'earn:curtir_flash:' || b::text || ':' || fl::text;
  IF n <> 0 THEN RAISE EXCEPTION 'cenário 4 falhou: curtiu o próprio flash e pagou'; END IF;
  INSERT INTO flash_likes (flash_id, profile_id) VALUES (fl, a);
  SELECT count(*) INTO n FROM promo_credit_ledger WHERE ref = 'earn:curtir_flash:' || a::text || ':' || fl::text;
  IF n <> 1 THEN RAISE EXCEPTION 'cenário 4 falhou: curtir de outra pessoa não pagou (%)', n; END IF;

  RAISE NOTICE 'OK: cenários de crédito por ação passaram';
END $$;
ROLLBACK;
