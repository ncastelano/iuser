-- Comentários em publicações e em perfis passam a contar como a missão "Comentário" (mesma regra e
-- mesmo limite diário do comentário em flash). Quem comenta na própria publicação ou no próprio perfil
-- não recebe. Falhas viram aviso no log (antes eram engolidas em silêncio).
INSERT INTO public.gamification_rule_map (rule_code, mission_code)
VALUES ('comentar_publicacao', 'comentario')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public._credit_on_comment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_dono uuid;
    v_res jsonb;
BEGIN
    IF NEW.profile_id IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.comment_type = 'publication' AND NEW.publication_id IS NOT NULL THEN
        SELECT COALESCE(p.owner_id, s.owner_id) INTO v_dono
        FROM public.products p
        LEFT JOIN public.stores s ON s.id = p.store_id
        WHERE p.id = NEW.publication_id;
    ELSIF NEW.comment_type = 'profile' AND NEW.profile_target_id IS NOT NULL THEN
        v_dono := NEW.profile_target_id;
    ELSE
        RETURN NEW;
    END IF;

    IF v_dono IS NULL OR v_dono = NEW.profile_id THEN
        RETURN NEW;
    END IF;

    BEGIN
        v_res := public.grant_promo_earning(NEW.profile_id, 'comentar_publicacao', NEW.id::text);
    EXCEPTION WHEN OTHERS THEN
        RAISE WARNING 'comentario % nao pagou: %', NEW.id, SQLERRM;
    END;
    RETURN NEW;
END
$function$;

DROP TRIGGER IF EXISTS trg_credit_on_comment ON public.comments;
CREATE TRIGGER trg_credit_on_comment
    AFTER INSERT ON public.comments
    FOR EACH ROW
    EXECUTE FUNCTION public._credit_on_comment();

-- Novidade no Fórum (regra do projeto: toda mudança visível ganha uma).
INSERT INTO public.forum_releases (version, title, summary, added, improved, removed)
SELECT '3.0.55', 'Comentários em publicações e perfis pagam',
       'Comentar numa publicação ou no perfil de alguém conta para a missão Comentário, com o mesmo limite diário.',
       ARRAY['Comentários em publicações e em perfis entram na missão Comentário'],
       ARRAY['Comentar na própria publicação ou no próprio perfil não conta'],
       ARRAY[]::text[]
WHERE NOT EXISTS (SELECT 1 FROM public.forum_releases WHERE version = '3.0.55');
