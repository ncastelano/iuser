-- Auditoria de 01/12/2026, item B4: store_checkin_log não tinha chave primária (duplicatas e problemas de replicação).
-- Acrescenta um id gerado e a chave primária. Não muda nenhum dado existente (só ganha um id). Rollback: supabase/rollbacks/store_checkin_log_pk_rollback.sql
ALTER TABLE public.store_checkin_log ADD COLUMN IF NOT EXISTS id uuid NOT NULL DEFAULT gen_random_uuid();
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.store_checkin_log'::regclass AND contype = 'p') THEN
    ALTER TABLE public.store_checkin_log ADD CONSTRAINT store_checkin_log_pkey PRIMARY KEY (id);
  END IF;
END $$;
