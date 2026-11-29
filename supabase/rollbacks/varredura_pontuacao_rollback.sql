BEGIN;
UPDATE public.outdoor_rules SET rolls_up = false WHERE kind = 'produtos' AND signal IN ('sold', 'stars');
UPDATE public.outdoor_rules SET weight = 3 WHERE kind = 'motoristas' AND signal = 'rides';
UPDATE public.outdoor_rules SET weight = 2 WHERE kind = 'motoristas' AND signal = 'deliveries';
UPDATE public.point_rules SET points = 5, is_active = false WHERE event = 'purchase_completed';
UPDATE public.point_rules SET points = 10, is_active = false WHERE event = 'review_given';
UPDATE public.points_settings SET use_total_score = false, updated_at = now();
SELECT public.refresh_outdoor_scores();
COMMIT;
