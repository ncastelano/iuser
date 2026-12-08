-- Rollback de 20261130000236: remove só as assinaturas criadas por esse backfill.
DELETE FROM public.subscriptions
WHERE granted_reason = 'Pós-pago automático · sem plano válido em 08/12/2026';
