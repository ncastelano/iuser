-- A distância mínima (km incluídos na base) da tarifa iUser de CARRO passa de 5 para 3 km.
-- Só muda o carro; moto e bicicleta seguem como estão. O texto "Até X km" e as contas usam este valor.
-- Rollback: supabase/rollbacks/platform_car_base_3km_rollback.sql
UPDATE public.platform_tariffs SET base_distance_km = 3 WHERE vehicle_kind = 'carro';
