-- Rollback de 20261214000000_appointment_profile_agenda.sql
DROP FUNCTION IF EXISTS public.set_appointment_profile_visibility(uuid, boolean);
ALTER TABLE public.appointments DROP COLUMN IF EXISTS show_on_profile_agenda;
