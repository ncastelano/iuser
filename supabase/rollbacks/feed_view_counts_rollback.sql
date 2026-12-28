-- Desfaz 20261230000224: tira a função de contagem de visualizações do feed.
drop function if exists public.get_item_view_counts(text, uuid[]);
