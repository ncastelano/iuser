-- Desfaz 20261230000207_item_visits.sql (e a novidade 3.0.67 da 20261230000208). Não é executado sozinho:
-- apaga o registro de visitas (dados perdidos) — só rode se decidir voltar atrás.
begin;
drop function if exists public.my_product_visit_summary(uuid);
drop function if exists public.my_item_visits(uuid, int);
drop function if exists public.record_item_visit(text, uuid, text, text, text, text);
drop table if exists public.item_visits;
delete from public.forum_releases where version = '3.0.67';
commit;
