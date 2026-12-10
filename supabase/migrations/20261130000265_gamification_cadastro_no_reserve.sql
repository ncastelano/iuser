-- Missões de cadastro (cadastro_loja, cadastro_veiculo) deixam de esperar a reserva de vendas de plano:
-- são pagas do orçamento do nível e não consomem a reserva. As demais missões seguem a regra da reserva.
CREATE OR REPLACE FUNCTION public.gamification_award(p_profile uuid, p_code text, p_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_level integer;
    v_m public.gamification_missions%ROWTYPE;
    v_sale integer;
    v_budget integer;
    v_room bigint;
    v_take bigint;
    v_remaining bigint;
    v_lvl integer;
    v_first boolean := true;
    v_lost bigint := 0;
    v_xp integer := 0;
    v_money bigint := 0;
    v_res bigint;
    v_dia timestamptz := date_trunc('day', now() AT TIME ZONE 'America/Porto_Velho') AT TIME ZONE 'America/Porto_Velho';
    v_cap integer;
    v_dia_missao bigint;
    v_dia_dinheiro bigint;
BEGIN
    IF p_profile IS NULL OR p_code IS NULL OR p_ref IS NULL OR btrim(p_ref) = '' THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
    END IF;
    IF EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND ref = p_ref) THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'duplicate_ref');
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended('gamification:' || p_profile::text, 0));
    v_level := public._gam_current_level(p_profile);

    SELECT * INTO v_m FROM public.gamification_missions WHERE level = v_level AND code = p_code AND is_active;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', false, 'reason', 'not_in_level', 'level', v_level);
    END IF;

    IF v_m.kind = 'plan' THEN
        SELECT sale_cents INTO v_sale FROM public.gamification_levels WHERE level = v_level;
        v_remaining := v_m.value_cents;
        v_lvl := v_level;
        WHILE v_remaining > 0 AND v_lvl <= 7 LOOP
            SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = v_lvl;
            v_room := GREATEST(v_budget - public._gam_money(p_profile, v_lvl), 0);
            v_take := LEAST(v_remaining, v_room);
            IF v_take > 0 OR v_first THEN
                INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, reserve_cents, xp, ref)
                VALUES (p_profile, v_lvl, p_code, 'plan', v_take,
                        CASE WHEN v_first THEN GREATEST(v_sale - v_m.value_cents, 0) ELSE 0 END,
                        CASE WHEN v_first THEN v_m.xp ELSE 0 END, p_ref);
                IF v_first THEN v_xp := v_m.xp; END IF;
                v_money := v_money + v_take;
                v_first := false;
            END IF;
            v_remaining := v_remaining - v_take;
            v_lvl := v_lvl + 1;
        END LOOP;
        v_lost := v_remaining;
        PERFORM public._gam_carry(p_profile, v_level);
    ELSE
        IF EXISTS (SELECT 1 FROM public.gamification_ledger WHERE profile_id = p_profile AND level = v_level AND code = p_code) THEN
            RETURN jsonb_build_object('ok', false, 'reason', 'already_done_in_level', 'level', v_level);
        END IF;
        IF v_m.daily_limit IS NOT NULL THEN
            SELECT COUNT(*) INTO v_dia_missao FROM public.gamification_ledger
             WHERE profile_id = p_profile AND code = p_code AND created_at >= v_dia;
            IF v_dia_missao >= v_m.daily_limit THEN
                RETURN jsonb_build_object('ok', false, 'reason', 'daily_limit', 'level', v_level);
            END IF;
        END IF;
        SELECT daily_cap_cents INTO v_cap FROM public.credit_settings WHERE id = 1;
        SELECT COALESCE(SUM(money_cents), 0) INTO v_dia_dinheiro FROM public.gamification_ledger
         WHERE profile_id = p_profile AND kind = 'money' AND created_at >= v_dia;
        IF v_m.value_cents > 0 AND v_dia_dinheiro + v_m.value_cents > COALESCE(v_cap, 5000) THEN
            RETURN jsonb_build_object('ok', false, 'reason', 'daily_cap', 'level', v_level);
        END IF;
        v_res := public._gam_reserve(p_profile, v_level);
        -- Missões de cadastro (loja e motorista) são pagas do orçamento do nível, sem esperar a reserva de vendas de plano
        IF v_m.value_cents > 0 AND v_res < v_m.value_cents AND p_code NOT IN ('cadastro_loja', 'cadastro_veiculo') THEN
            RETURN jsonb_build_object('ok', false, 'reason', 'waiting_reserve', 'level', v_level,
                                      'needed_cents', v_m.value_cents, 'available_cents', v_res);
        END IF;
        SELECT budget_cents INTO v_budget FROM public.gamification_levels WHERE level = v_level;
        v_room := GREATEST(v_budget - public._gam_money(p_profile, v_level), 0);
        v_take := LEAST(v_m.value_cents, v_room);
        INSERT INTO public.gamification_ledger (profile_id, level, code, kind, money_cents, reserve_cents, xp, ref)
        VALUES (p_profile, v_level, p_code, v_m.kind, v_take,
                CASE WHEN p_code IN ('cadastro_loja', 'cadastro_veiculo') THEN 0 ELSE -v_take END, v_m.xp, p_ref);
        v_xp := v_m.xp;
        v_money := v_take;
        v_lost := v_m.value_cents - v_take;
        PERFORM public._gam_carry(p_profile, v_level);
    END IF;

    RETURN jsonb_build_object('ok', true, 'level', v_level, 'code', p_code, 'money_cents', v_money,
                              'xp', v_xp, 'lost_cents', v_lost);
END
$function$;
