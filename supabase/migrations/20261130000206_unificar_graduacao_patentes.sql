-- iUser Conquistas — UNIFICA A GRADUAÇÃO COM AS PATENTES (decisão de 02/12/2026)
-- Uma escala só: Bronze · Prata · Ouro · Platina · Diamante. O "Inicial" deixa de existir como nível: vira o Bronze (entrada).
--   • Faixas de XP (trilha Recrutador, que é a graduação): Bronze 0–499 · Prata 500–1.499 · Ouro 1.500–3.499 · Platina 3.500–6.999 · Diamante 7.000+.
--   • Comissão de cada nome mantida: Bronze 40% (a entrada, que é onde quase todo mundo já está) · Prata 55% · Ouro 60% · Platina 65% · Diamante 70%.
--     Consequência: quem estava no Inicial (40%) continua com 40%. Quem estava no Bronze de 50% passa para 40%.
--   • As referências do Inicial (estado das pessoas, comissões e histórico) passam para o Bronze. O Inicial fica desligado, só como registro.
--   • Não recalcula ninguém agora: quem já tem XP suficiente sobe no próximo ponto (é o mesmo comportamento de sempre).
-- Rollback: supabase/rollbacks/unificar_graduacao_patentes_rollback.sql

DO $$
DECLARE v_inicial uuid; v_bronze uuid;
BEGIN
    SELECT id INTO v_inicial FROM public.network_levels WHERE lower(btrim(name)) = 'inicial';
    SELECT id INTO v_bronze  FROM public.network_levels WHERE lower(btrim(name)) = 'bronze';
    IF v_bronze IS NULL THEN RAISE EXCEPTION 'nível Bronze não encontrado'; END IF;

    -- 1) move tudo que apontava para o Inicial para o Bronze
    IF v_inicial IS NOT NULL THEN
        UPDATE public.user_network_state SET highest_level_id = v_bronze WHERE highest_level_id = v_inicial;
        UPDATE public.user_network_state SET manual_level_id = v_bronze WHERE manual_level_id = v_inicial;
        UPDATE public.commissions SET level_id = v_bronze WHERE level_id = v_inicial;
        UPDATE public.user_level_history SET previous_level_id = v_bronze WHERE previous_level_id = v_inicial;
        UPDATE public.user_level_history SET new_level_id = v_bronze WHERE new_level_id = v_inicial;
    END IF;
END $$;

-- 2) ordem: evita colisão de level_order
UPDATE public.network_levels SET level_order = 100 + level_order;

-- 3) a escada final
UPDATE public.network_levels SET level_order = 1, is_active = true, min_track_xp = 0,    min_direct_referrals = 0,  commission_prepaid_bp = 4000, commission_postpaid_bp = 4000, updated_at = now() WHERE lower(btrim(name)) = 'bronze';
UPDATE public.network_levels SET level_order = 2, is_active = true, min_track_xp = 500,  min_direct_referrals = 5,  commission_prepaid_bp = 5500, commission_postpaid_bp = 5500, updated_at = now() WHERE lower(btrim(name)) = 'prata';
UPDATE public.network_levels SET level_order = 3, is_active = true, min_track_xp = 1500, min_direct_referrals = 10, commission_prepaid_bp = 6000, commission_postpaid_bp = 6000, updated_at = now() WHERE lower(btrim(name)) = 'ouro';
UPDATE public.network_levels SET level_order = 4, is_active = true, min_track_xp = 3500, min_direct_referrals = 15, commission_prepaid_bp = 6500, commission_postpaid_bp = 6500, updated_at = now() WHERE lower(btrim(name)) = 'platina';
UPDATE public.network_levels SET level_order = 5, is_active = true, min_track_xp = 7000, min_direct_referrals = 20, commission_prepaid_bp = 7000, commission_postpaid_bp = 7000, updated_at = now() WHERE lower(btrim(name)) = 'diamante';
-- o Inicial fica desligado (registro antigo), fora da escada
UPDATE public.network_levels SET is_active = false, level_order = 99, updated_at = now() WHERE lower(btrim(name)) = 'inicial';
