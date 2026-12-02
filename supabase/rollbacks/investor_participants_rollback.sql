-- Rollback de 20261130000185_investor_participants.sql: remove as participações e os pagamentos registrados.
DROP TRIGGER IF EXISTS investor_payouts_guard ON public.investor_payouts;
DROP TRIGGER IF EXISTS investor_participants_limit ON public.investor_participants;
DROP FUNCTION IF EXISTS public._investor_payout_guard();
DROP FUNCTION IF EXISTS public._investor_limit();
DROP TABLE IF EXISTS public.investor_payouts;
DROP TABLE IF EXISTS public.investor_participants;
