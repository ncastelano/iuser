-- Rollback de 20261230000233: tira a novidade 3.0.77 do Fórum. Só dados.
delete from public.forum_releases where version = '3.0.77';
