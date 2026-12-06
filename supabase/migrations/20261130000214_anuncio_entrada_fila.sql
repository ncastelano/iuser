-- iUser — "Anuncie sua entrada" (decisão de 03/12/2026): o dono de perfil, loja ou veículo escolhe anunciar para as
-- pessoas com o iUser no celular. Um envio por minuto; quem vem depois espera na fila e vê quanto falta.
-- Cada perfil, loja ou veículo anuncia uma única vez. O envio é feito pelo servidor (rota /api/anuncio-entrada).
-- Rollback: supabase/rollbacks/anuncio_entrada_fila_rollback.sql

CREATE TABLE IF NOT EXISTS public.signup_announcements (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind        text NOT NULL CHECK (kind IN ('pessoa', 'loja', 'veiculo')),
    subject_id  uuid NOT NULL,
    owner_id    uuid NOT NULL,
    title       text NOT NULL,
    body        text NOT NULL,
    url         text NOT NULL CHECK (url LIKE '/%'),
    status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent')),
    created_at  timestamptz NOT NULL DEFAULT now(),
    sent_at     timestamptz,
    recipients  integer,
    sent        integer,
    UNIQUE (kind, subject_id)
);
CREATE INDEX IF NOT EXISTS signup_announcements_queue_idx ON public.signup_announcements (status, created_at);
ALTER TABLE public.signup_announcements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.signup_announcements FROM PUBLIC, anon, authenticated;

-- Pega o próximo da fila, respeitando 1 envio por minuto. Só o servidor. Devolve vazio se ainda não é a vez.
CREATE OR REPLACE FUNCTION public.claim_next_announcement()
RETURNS SETOF public.signup_announcements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE r public.signup_announcements;
BEGIN
    IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Só o serviço.' USING ERRCODE = '42501'; END IF;
    -- um envio por minuto: se o último começou há menos de 60 s (ou outro está enviando), não envia agora
    IF EXISTS (SELECT 1 FROM public.signup_announcements WHERE status = 'sending')
       OR EXISTS (SELECT 1 FROM public.signup_announcements WHERE status = 'sent' AND sent_at > now() - interval '60 seconds') THEN
        RETURN;
    END IF;
    SELECT * INTO r FROM public.signup_announcements WHERE status = 'pending'
     ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN RETURN; END IF;
    UPDATE public.signup_announcements SET status = 'sending', sent_at = now() WHERE id = r.id RETURNING * INTO r;
    RETURN NEXT r;
END
$$;

-- Termina o envio de um anúncio (quantas pessoas havia e quantos aparelhos receberam).
CREATE OR REPLACE FUNCTION public.finish_announcement(p_id uuid, p_recipients integer, p_sent integer)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    UPDATE public.signup_announcements SET status = 'sent', recipients = p_recipients, sent = p_sent, sent_at = now()
     WHERE id = p_id AND auth.role() = 'service_role';
$$;

-- Quanto falta para este anúncio sair: o tempo até o próximo minuto livre, mais 1 minuto por anúncio na frente.
CREATE OR REPLACE FUNCTION public.announcement_wait_seconds(p_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
    WITH me AS (SELECT created_at FROM public.signup_announcements WHERE id = p_id),
    last_send AS (SELECT max(sent_at) AS at FROM public.signup_announcements WHERE status IN ('sent', 'sending')),
    ahead AS (SELECT count(*) AS n FROM public.signup_announcements sa, me
               WHERE sa.status = 'pending' AND sa.created_at < me.created_at)
    SELECT greatest(0, ceil(
        greatest(0, extract(epoch FROM (last_send.at + interval '60 seconds' - now())))
        + 60 * ahead.n
    ))::integer
    FROM ahead LEFT JOIN last_send ON true
$$;

REVOKE ALL ON FUNCTION public.claim_next_announcement() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_announcement(uuid, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.announcement_wait_seconds(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.announcement_wait_seconds(uuid) TO service_role;
