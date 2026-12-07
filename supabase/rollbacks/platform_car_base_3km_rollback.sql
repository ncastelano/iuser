-- Desfaz 20261130000225_platform_car_base_3km.sql: volta a distância mínima do carro para 5 km.
UPDATE public.platform_tariffs SET base_distance_km = 5 WHERE vehicle_kind = 'carro';
