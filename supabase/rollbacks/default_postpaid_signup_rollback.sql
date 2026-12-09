-- Rollback de 20261130000235: volta a não dar o Pós-pago a perfis novos.
DROP TRIGGER IF EXISTS profiles_default_postpaid ON public.profiles;
DROP FUNCTION IF EXISTS public._default_postpaid_on_signup();
