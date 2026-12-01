-- Desfaz a migration 20261130000182: tira a chave primária e a coluna id (os demais dados não mudam).
ALTER TABLE public.store_checkin_log DROP CONSTRAINT IF EXISTS store_checkin_log_pkey;
ALTER TABLE public.store_checkin_log DROP COLUMN IF EXISTS id;
