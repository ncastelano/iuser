-- Rollback de 20261130000239: remove o SELECT de authenticated em profile_presence.
REVOKE SELECT ON public.profile_presence FROM authenticated;
