-- Rollback de 20261230000227_my_recent_views.sql: remove a função de "Vistos recentemente" (a tela volta ao histórico só de produtos).
drop function if exists public.my_recent_views(int);
