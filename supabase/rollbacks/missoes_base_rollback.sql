-- Rollback de 20261130000205_missoes_base.sql: volta as faixas de patente e os valores das conquistas (valores de antes da migração),
-- e tira favoritos, tempo online e funções novas. Os dados de favoritos e de tempo online são apagados junto com as tabelas.
UPDATE public.track_ranks SET min_xp = CASE track || ':' || code
    WHEN 'consumidor:bronze' THEN 0 WHEN 'consumidor:prata' THEN 1000 WHEN 'consumidor:ouro' THEN 5000 WHEN 'consumidor:platina' THEN 15000 WHEN 'consumidor:diamante' THEN 40000
    WHEN 'comerciante:bronze' THEN 0 WHEN 'comerciante:prata' THEN 100 WHEN 'comerciante:ouro' THEN 500 WHEN 'comerciante:platina' THEN 1500 WHEN 'comerciante:diamante' THEN 4000
    WHEN 'motorista:bronze' THEN 0 WHEN 'motorista:prata' THEN 100 WHEN 'motorista:ouro' THEN 500 WHEN 'motorista:platina' THEN 1500 WHEN 'motorista:diamante' THEN 4000
    WHEN 'prestador:bronze' THEN 0 WHEN 'prestador:prata' THEN 100 WHEN 'prestador:ouro' THEN 500 WHEN 'prestador:platina' THEN 1500 WHEN 'prestador:diamante' THEN 4000
    ELSE min_xp END
 WHERE track IN ('consumidor', 'comerciante', 'motorista', 'prestador');
UPDATE public.achievements SET rule_value = 100  WHERE code IN ('vendedor-prata', 'motorista-prata');
UPDATE public.achievements SET rule_value = 500  WHERE code = 'vendedor-ouro';
UPDATE public.achievements SET rule_value = 4000 WHERE code = 'placa-diamante-comerciante';
DROP FUNCTION IF EXISTS public.record_driver_online();
DROP FUNCTION IF EXISTS public.my_favorites();
DROP FUNCTION IF EXISTS public.toggle_driver_favorite(uuid);
DROP FUNCTION IF EXISTS public.toggle_product_favorite(uuid);
DROP TABLE IF EXISTS public.driver_online_minutes;
DROP TABLE IF EXISTS public.driver_favorites;
DROP TABLE IF EXISTS public.product_favorites;
