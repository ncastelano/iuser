-- Rollback de 20261130000187_signup_device_limit.sql (aplique DEPOIS do rollback da 20261130000188, que usa _same_device).
DROP TRIGGER IF EXISTS auth_users_device_guard ON auth.users;
DROP FUNCTION IF EXISTS public.auth_users_device_guard();
DROP FUNCTION IF EXISTS public.register_my_device(text);
DROP FUNCTION IF EXISTS public.signup_device_allowed(text);
DROP FUNCTION IF EXISTS public._same_device(uuid, uuid);
DROP FUNCTION IF EXISTS public._device_allows_signup(text);
DROP FUNCTION IF EXISTS public._device_signup_count(text);
DROP FUNCTION IF EXISTS public._device_exempt(text);
DROP FUNCTION IF EXISTS public._device_hash(text);
DROP TABLE IF EXISTS public.signup_device_settings;
DROP TABLE IF EXISTS public.account_devices;
