-- Rollback de 20261130000206_unificar_graduacao_patentes.sql: volta a escada de seis níveis com os valores de antes da fusão.
-- As referências movidas do Inicial para o Bronze (estado das pessoas, comissões e histórico) NÃO voltam sozinhas.
UPDATE public.network_levels SET level_order = 100 + level_order;
UPDATE public.network_levels SET level_order = 1, is_active = true, min_track_xp = 0,    min_direct_referrals = 0,  commission_prepaid_bp = 5000, commission_postpaid_bp = 5000 WHERE name = 'Bronze';
UPDATE public.network_levels SET level_order = 2, min_track_xp = 1000, min_direct_referrals = 5 WHERE name = 'Prata';
UPDATE public.network_levels SET level_order = 3, min_track_xp = 2000, min_direct_referrals = 10 WHERE name = 'Ouro';
UPDATE public.network_levels SET level_order = 4, min_track_xp = 3600, min_direct_referrals = 15 WHERE name = 'Platina';
UPDATE public.network_levels SET level_order = 6, min_track_xp = 4000, min_direct_referrals = 20 WHERE name = 'Diamante';
UPDATE public.network_levels SET level_order = 5 WHERE lower(btrim(name)) = 'inicial';
UPDATE public.network_levels SET is_active = true, min_track_xp = 0, min_direct_referrals = 0 WHERE lower(btrim(name)) = 'inicial';
