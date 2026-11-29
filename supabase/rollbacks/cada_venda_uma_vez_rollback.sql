BEGIN;
UPDATE public.outdoor_rules SET rolls_up = true WHERE kind = 'produtos' AND signal IN ('sold', 'stars');
UPDATE public.outdoor_rules SET rolls_up = true WHERE kind = 'digitais' AND signal = 'sales';
SELECT public.refresh_outdoor_scores();
COMMIT;
