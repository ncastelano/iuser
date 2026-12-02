-- Participações liberadas pelo administrador (valor fixo por período, pago pelo administrador por fora do sistema).
-- Só o administrador geral escreve e lê. Nenhuma tabela desta migration tem acesso do app (anon/authenticated).
-- Limites no banco: no máximo 20 participações ativas e valor entre R$ 3,00 e R$ 5,00 por pessoa.
-- Não há pagamento automático: o sistema só registra o que foi combinado e o que o administrador marcou como pago.
-- Rollback: supabase/rollbacks/investor_participants_rollback.sql

CREATE TABLE IF NOT EXISTS public.investor_participants (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id   uuid NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount_cents integer NOT NULL CHECK (amount_cents BETWEEN 300 AND 500),
    pix_key      text,
    note         text,
    status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'removed')),
    created_at   timestamptz NOT NULL DEFAULT now(),
    created_by   uuid,
    updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.investor_payouts (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id uuid NOT NULL REFERENCES public.investor_participants(id) ON DELETE CASCADE,
    period         text NOT NULL CHECK (period ~ '^[0-9]{4}-[0-9]{2}$'),
    amount_cents   integer NOT NULL CHECK (amount_cents > 0),
    status         text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
    paid_at        timestamptz,
    paid_by        uuid,
    created_at     timestamptz NOT NULL DEFAULT now(),
    UNIQUE (participant_id, period)
);

ALTER TABLE public.investor_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investor_payouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.investor_participants FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.investor_payouts FROM PUBLIC, anon, authenticated;

-- No máximo 20 participações ativas ao mesmo tempo.
CREATE OR REPLACE FUNCTION public._investor_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
        IF (SELECT count(*) FROM public.investor_participants WHERE status = 'active' AND id <> NEW.id) >= 20 THEN
            RAISE EXCEPTION 'investor_limit_reached' USING ERRCODE = '23514', HINT = 'investor_limit';
        END IF;
    END IF;
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS investor_participants_limit ON public.investor_participants;
CREATE TRIGGER investor_participants_limit
    BEFORE INSERT OR UPDATE ON public.investor_participants
    FOR EACH ROW EXECUTE FUNCTION public._investor_limit();

-- Não pagar duas vezes: depois de marcado como pago, o período não volta a pendente.
CREATE OR REPLACE FUNCTION public._investor_payout_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF OLD.status = 'paid' AND NEW.status IS DISTINCT FROM 'paid' THEN
        RAISE EXCEPTION 'investor_payout_already_paid' USING ERRCODE = '23514', HINT = 'payout_paid';
    END IF;
    IF OLD.status = 'paid' AND (NEW.amount_cents IS DISTINCT FROM OLD.amount_cents OR NEW.period IS DISTINCT FROM OLD.period) THEN
        RAISE EXCEPTION 'investor_payout_locked' USING ERRCODE = '23514', HINT = 'payout_paid';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS investor_payouts_guard ON public.investor_payouts;
CREATE TRIGGER investor_payouts_guard
    BEFORE UPDATE ON public.investor_payouts
    FOR EACH ROW EXECUTE FUNCTION public._investor_payout_guard();

REVOKE ALL ON FUNCTION public._investor_limit() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public._investor_payout_guard() FROM PUBLIC, anon, authenticated;
