-- iUser Conquistas, etapa 5 — motor de missões (decisões de 02/12/2026, docs/conquistas/POLITICA-XP-MISSOES.md)
--   • Catálogo `missions` (51 missões: 42 ativas e 9 inativas, com o motivo de cada inativa).
--   • Cada conquista de missão grava em `mission_completions` UMA vez por período (inicial, diária, semanal ou mensal)
--     e lança o XP pelo motor de pontos (`_award_points`) com a regra `mis_<código>` (counts_person = false: é XP de trilha).
--   • Missões repetíveis têm teto de 300 XP por trilha por dia (dia de Porto Velho). Quem passa do teto espera o próximo dia.
--   • Bônus, não XP extra: a missão premia o marco; a ação que a alimenta já dá o XP normal da regra de pontos.
--   • Conquista permanente: estornar a ação que a gerou NÃO tira a missão (igual às medalhas).
--   • Verificação: `check_my_missions()` (o app chama) e `_missions_evaluate_batch` a cada 15 min (pg_cron).
-- Rollback: supabase/rollbacks/missions_engine_rollback.sql
-- Pendente de evidência (inativas, com motivo no catálogo): C1 (foto padrão), C10 (favorito de pedido), M7 e P5 (histórico de horário),
-- M11 e P9 (compartilhamento por semana: só há contador acumulado), P7 (evento de resposta), D7 (histórico de foto do veículo), R6 (1ª atividade no mês).
-- D4 conta entregas de loja concluídas; a exigência de prova de entrega fica para quando ela existir neste ramo.

-- ── 1) Catálogo ─────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.missions (
    code            text PRIMARY KEY CHECK (code ~ '^[A-Z][0-9]{1,2}$'),
    track           text NOT NULL REFERENCES public.xp_tracks(code) ON UPDATE CASCADE,
    difficulty      text NOT NULL CHECK (difficulty IN ('muito-facil','facil','media','dificil','muito-dificil','lendaria')),
    xp              integer NOT NULL CHECK (xp > 0),
    goal            integer NOT NULL CHECK (goal > 0),
    period          text NOT NULL CHECK (period IN ('inicial','diaria','semanal','mensal','lendaria')),
    repeatable      boolean NOT NULL,
    metric          text NOT NULL,
    title           text NOT NULL,
    description     text NOT NULL,
    active          boolean NOT NULL DEFAULT true,
    inactive_reason text,
    sort_order      integer NOT NULL DEFAULT 0,
    CHECK (repeatable = (period IN ('diaria','semanal','mensal'))),
    CHECK (active OR inactive_reason IS NOT NULL)
);
ALTER TABLE public.missions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.missions FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.mission_completions (
    profile_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    code        text NOT NULL REFERENCES public.missions(code),
    period_key  text NOT NULL,
    track       text NOT NULL REFERENCES public.xp_tracks(code),
    xp          integer NOT NULL CHECK (xp > 0),
    repeatable  boolean NOT NULL,
    completed_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (profile_id, code, period_key)
);
CREATE INDEX IF NOT EXISTS mission_completions_day_idx ON public.mission_completions (profile_id, track, completed_at);
ALTER TABLE public.mission_completions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mission_completions FROM PUBLIC, anon, authenticated;

-- ── 2) Períodos (fuso de Porto Velho) ───────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._mission_window(p_period text, p_at timestamptz,
    OUT period_key text, OUT t0 timestamptz, OUT t1 timestamptz)
RETURNS record
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $$
DECLARE loc timestamp := p_at AT TIME ZONE 'America/Porto_Velho';
BEGIN
    IF p_period = 'diaria' THEN
        period_key := to_char(loc, 'YYYY-MM-DD');
        t0 := date_trunc('day', loc) AT TIME ZONE 'America/Porto_Velho';
        t1 := t0 + interval '1 day';
    ELSIF p_period = 'semanal' THEN
        period_key := to_char(loc, 'IYYY-"S"IW');
        t0 := date_trunc('week', loc) AT TIME ZONE 'America/Porto_Velho';
        t1 := t0 + interval '7 days';
    ELSIF p_period = 'mensal' THEN
        period_key := to_char(loc, 'YYYY-MM');
        t0 := date_trunc('month', loc) AT TIME ZONE 'America/Porto_Velho';
        t1 := (date_trunc('month', loc) + interval '1 month') AT TIME ZONE 'America/Porto_Velho';
    ELSE
        period_key := 'uma-vez';
        t0 := '-infinity'::timestamptz;
        t1 := 'infinity'::timestamptz;
    END IF;
END
$$;

-- ── 3) Métricas: cada uma conta a evidência da pessoa dentro da janela [t0, t1) ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public._mission_metric(p uuid, m text, t0 timestamptz, t1 timestamptz)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v integer := 0; v_day date := (t0 AT TIME ZONE 'America/Porto_Velho')::date;
BEGIN
    -- consumidor: compras e uso
    IF m = 'compras_pagas' THEN
        SELECT count(*) INTO v FROM public.orders o
         WHERE o.buyer_id = p AND o.status = 'paid' AND o.created_at >= t0 AND o.created_at < t1;
    ELSIF m = 'lojas_distintas_compradas' THEN
        SELECT count(DISTINCT o.store_id) INTO v FROM public.orders o
         WHERE o.buyer_id = p AND o.status = 'paid' AND o.created_at >= t0 AND o.created_at < t1;
    ELSIF m = 'avaliacoes_pedidos' THEN
        SELECT count(DISTINCT pr.order_id) INTO v FROM public.product_reviews pr
         WHERE pr.profile_id = p AND pr.order_id IS NOT NULL AND pr.created_at >= t0 AND pr.created_at < t1;
    ELSIF m = 'compras_mesma_loja_mes' THEN
        SELECT count(DISTINCT o.store_id) INTO v FROM public.orders o
         WHERE o.buyer_id = p AND o.status = 'paid' AND o.created_at >= t0 AND o.created_at < t1
           AND EXISTS (SELECT 1 FROM public.orders old WHERE old.buyer_id = p AND old.store_id = o.store_id
                        AND old.status = 'paid' AND old.created_at < t0);
    ELSIF m = 'lojas_novas_visitadas' THEN
        SELECT count(DISTINCT sv.store_id) INTO v FROM public.store_visits sv
          JOIN public.stores s ON s.id = sv.store_id AND s.is_active
         WHERE sv.viewer_id = p AND sv.created_at >= t0 AND sv.created_at < t1
           AND NOT EXISTS (SELECT 1 FROM public.store_visits old WHERE old.viewer_id = p AND old.store_id = sv.store_id
                            AND old.created_at < t0);
    ELSIF m = 'mensagens_comunidade_capadas' THEN
        SELECT coalesce(sum(LEAST(c, 3)), 0) INTO v FROM (
            SELECT count(*) AS c FROM public.community_messages cm
             WHERE cm.profile_id = p AND cm.created_at >= t0 AND cm.created_at < t1 AND length(coalesce(cm.content, '')) >= 10
             GROUP BY (cm.created_at AT TIME ZONE 'America/Porto_Velho')::date) x;
    ELSIF m = 'corridas_passageiro' THEN
        SELECT count(*) INTO v FROM public.ride_requests r
         WHERE r.requester_id = p AND r.status = 'completed' AND r.created_at >= t0 AND r.created_at < t1;

    -- motorista
    ELSIF m = 'corridas_concluidas_motorista' THEN
        SELECT count(*) INTO v FROM public.ride_requests r
         WHERE r.driver_id = p AND r.status = 'completed' AND r.created_at >= t0 AND r.created_at < t1;
    ELSIF m = 'corridas_sem_cancelar_motorista' THEN
        IF NOT EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.driver_id = p AND r.cancelled_by = 'driver') THEN
            SELECT count(*) INTO v FROM public.ride_requests r WHERE r.driver_id = p AND r.status = 'completed';
        END IF;
    ELSIF m = 'entregas_loja_concluidas' THEN
        SELECT count(*) INTO v FROM public.ride_requests r
         WHERE r.driver_id = p AND r.status = 'completed' AND r.order_id IS NOT NULL
           AND r.created_at >= t0 AND r.created_at < t1;
    ELSIF m = 'avaliacoes_positivas_motorista' THEN
        SELECT count(DISTINCT rv.reviewer_id) INTO v FROM public.ride_reviews rv
         WHERE rv.reviewee_id = p AND rv.rating >= 4 AND rv.created_at >= t0 AND rv.created_at < t1;
    ELSIF m = 'perfil_motorista_completo' THEN
        IF EXISTS (SELECT 1 FROM public.driver_vehicles dv WHERE dv.driver_id = p
                    AND dv.driver_photo_url IS NOT NULL AND dv.car_photo_url IS NOT NULL)
           AND EXISTS (SELECT 1 FROM public.driver_payout_keys k WHERE k.driver_id = p) THEN
            v := 1;
        END IF;
    ELSIF m = 'online_minutos_dia' THEN
        SELECT coalesce(max(d.minutes), 0) INTO v FROM public.driver_online_minutes d
         WHERE d.profile_id = p AND d.day = v_day;

    -- comerciante (lojas que a pessoa é dona)
    ELSIF m = 'produtos_ativos_loja' THEN
        SELECT count(*) INTO v FROM public.products pr JOIN public.stores s ON s.id = pr.store_id
         WHERE s.owner_id = p AND pr.is_active;
    ELSIF m = 'oferta_promocional_loja' THEN
        SELECT count(*) INTO v FROM public.products pr JOIN public.stores s ON s.id = pr.store_id
         WHERE s.owner_id = p AND pr.is_active AND pr.compare_at_price > pr.price;
    ELSIF m = 'vendas_pagas_loja' THEN
        SELECT count(*) INTO v FROM public.orders o JOIN public.stores s ON s.id = o.store_id
         WHERE s.owner_id = p AND o.status = 'paid' AND o.buyer_id IS DISTINCT FROM p
           AND o.created_at >= t0 AND o.created_at < t1;
    ELSIF m = 'clientes_recorrentes_loja' THEN
        SELECT count(*) INTO v FROM (
            SELECT o.buyer_id FROM public.orders o JOIN public.stores s ON s.id = o.store_id
             WHERE s.owner_id = p AND o.status = 'paid' AND o.buyer_id IS NOT NULL AND o.buyer_id IS DISTINCT FROM p
             GROUP BY o.buyer_id HAVING count(*) >= 2) x;
    ELSIF m = 'avaliacoes_positivas_loja' THEN
        SELECT count(DISTINCT (pr.profile_id, pr.product_id)) INTO v FROM public.product_reviews pr
          JOIN public.stores s ON s.id = pr.store_id
         WHERE s.owner_id = p AND pr.rating >= 4 AND pr.profile_id IS DISTINCT FROM p
           AND pr.created_at >= t0 AND pr.created_at < t1;
    ELSIF m = 'vitrine_completa_loja' THEN
        SELECT count(*) INTO v FROM public.stores s
         WHERE s.owner_id = p AND s.logo_url IS NOT NULL AND length(coalesce(s.description, '')) >= 20
           AND s.business_hours IS NOT NULL;

    -- prestador
    ELSIF m = 'servicos_publicados_com_descricao' THEN
        SELECT count(*) INTO v FROM public.products pr
         WHERE pr.owner_id = p AND pr.listing_type = 'service_offer' AND pr.is_active
           AND length(coalesce(pr.description, '')) >= 20;
    ELSIF m = 'servicos_concluidos' THEN
        SELECT count(*) INTO v FROM public.appointments a
         WHERE a.status = 'completed' AND (a.owner_id = p OR a.provider_profile_id = p)
           AND a.customer_id IS DISTINCT FROM p AND a.completed_at >= t0 AND a.completed_at < t1;
    ELSIF m = 'clientes_recorrentes_servico' THEN
        SELECT count(*) INTO v FROM (
            SELECT a.customer_id FROM public.appointments a
             WHERE a.status = 'completed' AND (a.owner_id = p OR a.provider_profile_id = p)
               AND a.customer_id IS NOT NULL AND a.customer_id IS DISTINCT FROM p
             GROUP BY a.customer_id HAVING count(*) >= 2) x;
    ELSIF m = 'avaliacoes_positivas_servico' THEN
        SELECT count(DISTINCT ar.reviewer_id) INTO v FROM public.appointment_reviews ar
         WHERE ar.reviewee_id = p AND ar.rating >= 4 AND ar.reviewer_id IS DISTINCT FROM p
           AND ar.created_at >= t0 AND ar.created_at < t1;

    -- recrutador (convidados = profiles.upline_id = a pessoa)
    ELSIF m = 'convidados_ativos' THEN
        SELECT count(*) INTO v FROM public.profiles i WHERE i.upline_id = p AND (
               EXISTS (SELECT 1 FROM public.orders o WHERE o.buyer_id = i.id AND o.status = 'paid')
            OR EXISTS (SELECT 1 FROM public.ride_requests r WHERE r.requester_id = i.id AND r.status = 'completed')
            OR EXISTS (SELECT 1 FROM public.appointments a WHERE a.customer_id = i.id AND a.status = 'completed'));
    ELSIF m = 'convidados_com_loja_venda' THEN
        SELECT count(*) INTO v FROM public.profiles i WHERE i.upline_id = p AND EXISTS (
               SELECT 1 FROM public.stores s JOIN public.orders o ON o.store_id = s.id
                WHERE s.owner_id = i.id AND s.is_active AND o.status = 'paid');
    ELSIF m = 'convidados_que_convidaram' THEN
        SELECT count(*) INTO v FROM public.profiles i WHERE i.upline_id = p
           AND EXISTS (SELECT 1 FROM public.profiles k WHERE k.upline_id = i.id);

    -- favoritos
    ELSIF m = 'favoritos_produto' THEN
        SELECT count(*) INTO v FROM public.product_favorites f WHERE f.profile_id = p;
    ELSIF m = 'favoritos_motorista' THEN
        SELECT count(*) INTO v FROM public.driver_favorites f WHERE f.profile_id = p;
    END IF;
    RETURN coalesce(v, 0);
END
$$;

-- ── 4) Avaliação: concede o que já foi conquistado e ainda não foi concedido ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public._missions_evaluate(p uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
    m record;
    w record;
    v integer;
    spent integer;
    n integer := 0;
BEGIN
    IF p IS NULL THEN RETURN 0; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p) THEN RETURN 0; END IF;

    FOR m IN SELECT * FROM public.missions WHERE active ORDER BY sort_order, code LOOP
        SELECT * INTO w FROM public._mission_window(m.period, now());
        IF EXISTS (SELECT 1 FROM public.mission_completions c
                    WHERE c.profile_id = p AND c.code = m.code AND c.period_key = w.period_key) THEN
            CONTINUE;
        END IF;
        v := public._mission_metric(p, m.metric, w.t0, w.t1);
        IF v < m.goal THEN CONTINUE; END IF;

        IF m.repeatable THEN
            SELECT coalesce(sum(c.xp), 0) INTO spent FROM public.mission_completions c
             WHERE c.profile_id = p AND c.track = m.track AND c.repeatable
               AND c.completed_at >= public._iuser_day_start();
            IF spent + m.xp > 300 THEN CONTINUE; END IF;   -- teto diário de 300 XP por trilha
        END IF;

        INSERT INTO public.mission_completions (profile_id, code, period_key, track, xp, repeatable)
        VALUES (p, m.code, w.period_key, m.track, m.xp, m.repeatable)
        ON CONFLICT (profile_id, code, period_key) DO NOTHING;
        IF FOUND THEN
            PERFORM public._award_points(p, 'mis_' || lower(m.code), w.period_key);
            n := n + 1;
        END IF;
    END LOOP;
    RETURN n;
END
$$;

-- Lote para o agendamento: quem teve atividade nos últimos 2 dias (pontos, tempo online, pedido, agendamento ou venda).
CREATE OR REPLACE FUNCTION public._missions_evaluate_batch(p_limit integer DEFAULT 500)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE r record; n integer := 0;
BEGIN
    FOR r IN
        SELECT pid AS id FROM (
            SELECT ppe.profile_id AS pid FROM public.profile_points_events ppe WHERE ppe.created_at >= now() - interval '2 days'
            UNION SELECT dom.profile_id FROM public.driver_online_minutes dom WHERE dom.last_at >= now() - interval '2 days'
            UNION SELECT o.buyer_id FROM public.orders o WHERE o.updated_at >= now() - interval '2 days' AND o.buyer_id IS NOT NULL
            UNION SELECT s.owner_id FROM public.orders o JOIN public.stores s ON s.id = o.store_id
                WHERE o.updated_at >= now() - interval '2 days'
            UNION SELECT a.customer_id FROM public.appointments a WHERE a.updated_at >= now() - interval '2 days' AND a.customer_id IS NOT NULL
            UNION SELECT a.provider_profile_id FROM public.appointments a WHERE a.updated_at >= now() - interval '2 days' AND a.provider_profile_id IS NOT NULL
        ) x
        JOIN public.profiles pr ON pr.id = x.pid AND pr.is_active AND NOT coalesce(pr.is_blocked, false)
        LIMIT p_limit
    LOOP
        n := n + public._missions_evaluate(r.id);
    END LOOP;
    RETURN n;
END
$$;

-- ── 5) Para o app (a própria pessoa) ────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.check_my_missions()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    SELECT CASE WHEN auth.uid() IS NULL THEN 0 ELSE public._missions_evaluate(auth.uid()) END
$$;

-- Missões da pessoa: progresso no período atual, o que já foi conquistado e o XP de hoje por trilha.
CREATE OR REPLACE FUNCTION public.my_missions()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE v_me uuid := auth.uid(); m record; w record; v integer; done boolean; items jsonb := '[]'::jsonb; today jsonb;
BEGIN
    IF v_me IS NULL THEN RETURN NULL; END IF;
    FOR m IN SELECT * FROM public.missions WHERE active ORDER BY sort_order, code LOOP
        SELECT * INTO w FROM public._mission_window(m.period, now());
        v := public._mission_metric(v_me, m.metric, w.t0, w.t1);
        done := EXISTS (SELECT 1 FROM public.mission_completions c
                         WHERE c.profile_id = v_me AND c.code = m.code AND c.period_key = w.period_key);
        items := items || jsonb_build_object(
            'code', m.code, 'track', m.track, 'difficulty', m.difficulty, 'xp', m.xp,
            'title', m.title, 'description', m.description, 'period', m.period, 'repeatable', m.repeatable,
            'goal', m.goal, 'progress', LEAST(v, m.goal), 'completed', done, 'periodKey', w.period_key);
    END LOOP;
    SELECT coalesce(jsonb_object_agg(x.track, x.xp), '{}'::jsonb) INTO today FROM (
        SELECT c.track, sum(c.xp)::int AS xp FROM public.mission_completions c
         WHERE c.profile_id = v_me AND c.repeatable AND c.completed_at >= public._iuser_day_start() GROUP BY c.track) x;
    RETURN jsonb_build_object('missions', items, 'dailyRepeatableXp', today, 'dailyCap', 300);
END
$$;

-- ── 7) Permissões: o app só lê pelas funções; o motor roda no servidor e no agendamento ──────────────────────────────
REVOKE ALL ON FUNCTION public._mission_window(text, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._mission_metric(uuid, text, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._missions_evaluate(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._missions_evaluate_batch(integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_my_missions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_my_missions() TO authenticated;
REVOKE ALL ON FUNCTION public.my_missions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_missions() TO authenticated;

-- ── 8) Agendamento: a cada 15 minutos ──────────────────────────────────────────────────────────────────────────────
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'missions-evaluate') THEN
        PERFORM cron.unschedule('missions-evaluate');
    END IF;
    PERFORM cron.schedule('missions-evaluate', '*/15 * * * *', 'select public._missions_evaluate_batch(500);');
EXCEPTION WHEN undefined_table OR invalid_schema_name THEN
    RAISE NOTICE 'pg_cron indisponível: agendamento de missões não criado';
END
$$;

-- ── 9) Catálogo (51 missões) ───────────────────────────────────────────────────────────────────────────────────────
-- XP da política: muito fácil 10–25, fácil 30–60, média 70–120, difícil 150–250, muito difícil 300–500, lendária 600–1.000.
INSERT INTO public.missions (code, track, difficulty, xp, goal, period, repeatable, metric, title, description, active, inactive_reason, sort_order) VALUES
-- Consumidor (Comunidade)
('C1','consumidor','facil',40,1,'inicial',false,'perfil_completo_consumidor','Complete seu perfil','Nome, foto, descrição e endereço (foto padrão não conta).',false,'Falta verificar a foto padrão.',10),
('C2','consumidor','muito-facil',25,1,'inicial',false,'compras_pagas','Primeira compra','Conclua 1 pedido pago.',true,null,11),
('C3','consumidor','facil',50,3,'inicial',false,'lojas_distintas_compradas','Compre em 3 lojas','Pedidos pagos em 3 lojas diferentes.',true,null,12),
('C4','consumidor','facil',50,5,'inicial',false,'avaliacoes_pedidos','Avalie 5 pedidos','Avalie 5 pedidos pagos (1 por pedido).',true,null,13),
('C5','consumidor','facil',40,1,'mensal',true,'compras_mesma_loja_mes','Nova compra na mesma loja','1 pedido pago no mês em loja em que você já comprou.',true,null,14),
('C6','consumidor','muito-facil',20,1,'semanal',true,'lojas_novas_visitadas','Descubra uma loja nova','Visite 1 loja nunca visitada antes nesta semana.',true,null,15),
('C7','consumidor','facil',30,5,'semanal',true,'mensagens_comunidade_capadas','Converse em comunidades','5 mensagens na semana (até 3 por dia, mínimo 10 letras).',true,null,16),
('C8','consumidor','facil',40,1,'semanal',true,'corridas_passageiro','Corrida como passageiro','1 corrida concluída como passageiro nesta semana.',true,null,17),
('C9','consumidor','media',80,1,'mensal',true,'compras_pagas','Compra do mês','1 pedido pago no mês.',true,null,18),
('C10','consumidor','muito-facil',20,3,'inicial',false,'favoritos_pedido','Favorite 3 pedidos','3 pedidos favoritados.',false,'Favorito de pedido não existe neste ramo (está no ramo de itens).',19),
('C11','consumidor','lendaria',600,20,'inicial',false,'lojas_distintas_compradas','Compre em 20 lojas','Pedidos pagos em 20 lojas diferentes.',true,null,20),
('C12','consumidor','facil',60,10,'inicial',false,'favoritos_produto','Favorite 10 produtos','10 produtos nos favoritos.',true,null,21),
('C13','consumidor','muito-facil',25,3,'inicial',false,'favoritos_motorista','Favorite 3 motoristas','3 motoristas nos favoritos.',true,null,22),
-- Comerciante
('M1','comerciante','facil',50,5,'inicial',false,'produtos_ativos_loja','Cadastre 5 produtos','5 produtos ativos na sua loja.',true,null,30),
('M2','comerciante','muito-facil',20,1,'inicial',false,'oferta_promocional_loja','Primeira oferta','1 produto com preço promocional.',true,null,31),
('M3','comerciante','media',100,5,'inicial',false,'vendas_pagas_loja','Conclua 5 pedidos','5 vendas pagas (comprador diferente de você).',true,null,32),
('M4','comerciante','media',100,1,'inicial',false,'clientes_recorrentes_loja','Primeiro cliente recorrente','1 cliente com 2 ou mais pedidos pagos.',true,null,33),
('M5','comerciante','media',120,5,'inicial',false,'avaliacoes_positivas_loja','5 avaliações positivas','5 avaliações de 4 ou 5 estrelas de compradores (uma por comprador e produto).',true,null,34),
('M6','comerciante','facil',40,1,'inicial',false,'vitrine_completa_loja','Complete sua vitrine','Logo, descrição de 20 letras ou mais e horário.',true,null,35),
('M7','comerciante','muito-facil',15,1,'mensal',true,'horario_mudou','Atualize o horário','Horário mudou de fato no mês.',false,'Não há histórico de mudança de horário.',36),
('M8','comerciante','muito-facil',15,1,'diaria',true,'vendas_pagas_loja','Venda do dia','1 pedido pago no dia.',true,null,37),
('M9','comerciante','media',120,10,'semanal',true,'vendas_pagas_loja','Venda da semana','10 pedidos pagos na semana.',true,null,38),
('M10','comerciante','dificil',250,50,'mensal',true,'vendas_pagas_loja','Venda do mês','50 pedidos pagos no mês.',true,null,39),
('M11','comerciante','muito-facil',20,3,'semanal',true,'compartilhamentos_loja','Divulgue sua loja','3 compartilhamentos da loja na semana.',false,'Só há contador acumulado de compartilhamento, sem data.',40),
('M12','comerciante','lendaria',800,100,'inicial',false,'vendas_pagas_loja','100 vendas','100 pedidos pagos.',true,null,41),
-- Motorista
('D1','motorista','muito-facil',25,1,'inicial',false,'corridas_concluidas_motorista','Primeira corrida ou entrega','1 corrida ou entrega concluída.',true,null,50),
('D2','motorista','dificil',200,10,'inicial',false,'corridas_sem_cancelar_motorista','10 corridas sem cancelar','10 corridas concluídas e nenhuma cancelada por você.',true,null,51),
('D3','motorista','media',100,5,'semanal',true,'corridas_concluidas_motorista','5 corridas na semana','5 corridas concluídas na semana.',true,null,52),
('D4','motorista','dificil',250,20,'mensal',true,'entregas_loja_concluidas','20 entregas no mês','20 entregas de loja concluídas no mês.',true,null,53),
('D5','motorista','media',100,5,'inicial',false,'avaliacoes_positivas_motorista','5 avaliações positivas','5 avaliações de 4 ou 5 estrelas de passageiros diferentes.',true,null,54),
('D6','motorista','facil',50,1,'inicial',false,'perfil_motorista_completo','Complete seu perfil de motorista','Selfie, foto do veículo e chave Pix.',true,null,55),
('D7','motorista','muito-facil',15,1,'mensal',true,'foto_veiculo_trocada','Atualize o veículo','Foto do veículo trocada no mês.',false,'Não há histórico de troca de foto do veículo.',56),
('D8','motorista','dificil',250,40,'mensal',true,'corridas_concluidas_motorista','40 corridas no mês','40 corridas concluídas no mês.',true,null,57),
('D9','motorista','lendaria',1000,300,'inicial',false,'corridas_concluidas_motorista','300 corridas','300 corridas concluídas.',true,null,58),
('D10','motorista','media',40,240,'diaria',true,'online_minutos_dia','Fique online 4 horas','240 minutos com o modo motorista ligado, no dia.',true,null,59),
-- Prestador de serviços
('P1','prestador','muito-facil',20,1,'inicial',false,'servicos_publicados_com_descricao','Primeiro serviço','1 serviço publicado com descrição de 20 letras ou mais.',true,null,70),
('P2','prestador','media',120,5,'inicial',false,'servicos_concluidos','5 serviços concluídos','5 agendamentos concluídos (cliente diferente de você).',true,null,71),
('P3','prestador','media',120,5,'inicial',false,'avaliacoes_positivas_servico','5 avaliações positivas','5 avaliações de 4 ou 5 estrelas de clientes diferentes.',true,null,72),
('P4','prestador','dificil',200,3,'inicial',false,'clientes_recorrentes_servico','3 clientes recorrentes','3 clientes com 2 ou mais serviços concluídos.',true,null,73),
('P5','prestador','muito-facil',15,1,'mensal',true,'disponibilidade_mudou','Atualize a disponibilidade','Horário de atendimento mudou de fato no mês.',false,'Não há histórico de mudança de disponibilidade.',74),
('P6','prestador','dificil',220,10,'mensal',true,'servicos_concluidos','10 serviços no mês','10 serviços concluídos no mês.',true,null,75),
('P7','prestador','media',80,5,'semanal',true,'respostas_pedidos_servico','Responda 5 pedidos na semana','5 respostas a pedidos de serviço na semana.',false,'Evento de resposta a pedido ainda não foi confirmado.',76),
('P8','prestador','lendaria',800,100,'inicial',false,'servicos_concluidos','100 serviços','100 serviços concluídos.',true,null,77),
('P9','prestador','muito-facil',20,3,'semanal',true,'compartilhamentos_perfil','Divulgue seu perfil profissional','3 compartilhamentos do perfil na semana.',false,'Só há contador acumulado de compartilhamento, sem data.',78),
-- Recrutador (graduação)
('R1','recrutador','muito-facil',20,1,'inicial',false,'convidados_ativos','Primeiro convite','1 convidado com a 1ª atividade (compra, corrida ou serviço concluído).',true,null,90),
('R2','recrutador','facil',60,5,'inicial',false,'convidados_ativos','Convide 5 pessoas','5 convidados com atividade.',true,null,91),
('R3','recrutador','media',150,3,'inicial',false,'convidados_com_loja_venda','Ative 3 comerciantes','3 convidados com loja ativa e 1 venda paga.',true,null,92),
('R4','recrutador','media',100,1,'inicial',false,'convidados_que_convidaram','Ajude um recrutador','1 convidado que também convidou alguém.',true,null,93),
('R5','recrutador','dificil',250,10,'inicial',false,'convidados_ativos','Rede de 10 ativos','10 convidados com atividade.',true,null,94),
('R6','recrutador','media',120,3,'mensal',true,'convidados_primeira_atividade_mes','3 convidados no mês','3 convidados com a 1ª atividade no mês.',false,'Não há data da 1ª atividade de cada convidado.',95),
('R7','recrutador','lendaria',1000,50,'inicial',false,'convidados_ativos','50 ativos','50 convidados com atividade.',true,null,96);

-- ── 10) Regras de pontos: uma por missão ativa (o motor de pontos concede; a tela de pontuação do admin as lista) ─────
INSERT INTO public.point_events (event, label, description, track, counts_person, sort_order)
SELECT 'mis_' || lower(code), title, 'Missão: ' || description, track, false, 1000 + sort_order
  FROM public.missions WHERE active
ON CONFLICT (event) DO NOTHING;

INSERT INTO public.point_rules (event, action, label, description, track, counts_person, points, is_active, sort_order)
SELECT 'mis_' || lower(m.code), 'mis_' || lower(m.code), m.title, 'Missão ' || m.code || ' (bônus de marco)', m.track, false, m.xp, true, 1000 + m.sort_order
  FROM public.missions m
 WHERE m.active
   AND NOT EXISTS (SELECT 1 FROM public.point_rules r WHERE r.event = 'mis_' || lower(m.code));
