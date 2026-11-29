-- Rollback da 20261130000157: volta à regra <perfil>-<modelo> (111). Os endereços já trocados continuam guardados em old_slugs.
BEGIN;
UPDATE public.driver_vehicles SET vehicle_slug = old_slugs[array_length(old_slugs,1)] WHERE array_length(old_slugs,1) > 0 AND vehicle_slug LIKE 'motorista-%';
COMMIT;
