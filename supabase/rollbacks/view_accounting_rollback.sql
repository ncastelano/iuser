-- Desfaz a contabilidade de visualizações (migration 20261130000170). Apaga os totais contados até aqui.
DROP FUNCTION IF EXISTS public.get_view_totals(text, uuid[]);
DROP FUNCTION IF EXISTS public.record_views(text, uuid[]);
DROP FUNCTION IF EXISTS public.view_kind_ok(text);
DROP TABLE IF EXISTS public.view_anon_buckets;
DROP TABLE IF EXISTS public.view_hits;
DROP TABLE IF EXISTS public.view_totals;
