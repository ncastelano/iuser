-- Missão "Flash" (publicar um flash) passa a ser contada pelo motor de gamificação.
-- Antes a missão aparecia com o botão "Fazer", mas nenhum evento a registrava.
INSERT INTO public.gamification_rule_map (rule_code, mission_code)
VALUES ('publicar_flash', 'flash')
ON CONFLICT (rule_code) DO UPDATE SET mission_code = EXCLUDED.mission_code;

CREATE OR REPLACE FUNCTION public.gamification_on_flash_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
    PERFORM public.grant_promo_earning(NEW.author_id, 'publicar_flash', NEW.id::text);
    RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION public.gamification_on_flash_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS gamification_flash_insert ON public.flashes;
CREATE TRIGGER gamification_flash_insert
    AFTER INSERT ON public.flashes
    FOR EACH ROW EXECUTE FUNCTION public.gamification_on_flash_insert();
