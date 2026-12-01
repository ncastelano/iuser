-- Auditoria de 01/12/2026, item M9: saneamento de órfãos antes de criar chaves estrangeiras.
-- Causa confirmada: quando um pedido é apagado, ride_requests.order_id vai a NULL (ON DELETE SET NULL), mas
-- product_reviews.order_id e delivery_proofs.order_id NÃO são atualizados e ficam apontando para pedido inexistente.
-- O que muda (e só isto):
--   1) follows com following_id de perfil inexistente (452): APAGADOS (não há o que reatar). Backup antes.
--   2) product_reviews.order_id órfão (10.815): zerado (SET NULL). A AVALIAÇÃO FICA (é pública e vale para o produto).
--   3) delivery_proofs.order_id órfão (100): recalculado pela corrida (ride_requests.order_id, que hoje é NULL) e, sem pedido,
--      NULL. A PROVA NUNCA É APAGADA (é evidência de disputa). A coluna passa a aceitar NULL, porque a corrida de entrega
--      sem pedido não tem pedido. Quem busca prova pelo pedido (disputa) só enxerga provas com pedido, como antes.
-- Backups em schema "saneamento" (fora da API: sem grant para anon/authenticated). Rollback: supabase/rollbacks/orphans_cleanup_rollback.sql
-- Cenários: supabase/tests/orphans_cleanup_scenarios.sql. Aplicar pelo workflow aprovado na produção, só depois do staging.

CREATE SCHEMA IF NOT EXISTS saneamento;
REVOKE ALL ON SCHEMA saneamento FROM PUBLIC, anon, authenticated;

-- 0) backups (só o necessário para voltar atrás)
CREATE TABLE IF NOT EXISTS saneamento.follows_orfaos_20261201 AS
  SELECT f.* FROM public.follows f WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = f.following_id);
CREATE TABLE IF NOT EXISTS saneamento.reviews_order_20261201 AS
  SELECT r.id, r.order_id FROM public.product_reviews r
  WHERE r.order_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.id = r.order_id);
CREATE TABLE IF NOT EXISTS saneamento.proofs_order_20261201 AS
  SELECT d.ride_id, d.order_id FROM public.delivery_proofs d
  WHERE NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.id = d.order_id);
REVOKE ALL ON ALL TABLES IN SCHEMA saneamento FROM PUBLIC, anon, authenticated;

-- 1) seguimentos sem perfil
DELETE FROM public.follows f WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = f.following_id);

-- 2) avaliações: solta o pedido apagado, mantém a avaliação
UPDATE public.product_reviews r SET order_id = NULL
WHERE r.order_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.id = r.order_id);

-- 3) provas: aceita nulo e recalcula pela corrida (nunca apaga a prova)
ALTER TABLE public.delivery_proofs ALTER COLUMN order_id DROP NOT NULL;
UPDATE public.delivery_proofs d SET order_id = (
    SELECT rr.order_id FROM public.ride_requests rr
    WHERE rr.id = d.ride_id AND rr.order_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = rr.order_id)
  )
WHERE NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.id = d.order_id);

-- 4) confere: não pode sobrar órfão nenhum antes de criar as chaves
DO $$
DECLARE n bigint;
BEGIN
  SELECT count(*) INTO n FROM public.follows f WHERE NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = f.following_id);
  IF n > 0 THEN RAISE EXCEPTION 'saneamento: % seguimento(s) ainda órfão(s)', n; END IF;
  SELECT count(*) INTO n FROM public.product_reviews r WHERE r.order_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.id = r.order_id);
  IF n > 0 THEN RAISE EXCEPTION 'saneamento: % avaliação(ões) ainda órfã(s)', n; END IF;
  SELECT count(*) INTO n FROM public.delivery_proofs d WHERE d.order_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.orders o WHERE o.id = d.order_id);
  IF n > 0 THEN RAISE EXCEPTION 'saneamento: % prova(s) ainda órfã(s)', n; END IF;
END $$;

-- 5) chaves estrangeiras (criadas NOT VALID e validadas: a validação lê a tabela, mas não bloqueia escritas por muito tempo)
ALTER TABLE public.follows ADD CONSTRAINT follows_following_id_fkey FOREIGN KEY (following_id) REFERENCES public.profiles(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE public.follows VALIDATE CONSTRAINT follows_following_id_fkey;
ALTER TABLE public.product_reviews ADD CONSTRAINT product_reviews_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL NOT VALID;
ALTER TABLE public.product_reviews VALIDATE CONSTRAINT product_reviews_order_id_fkey;
ALTER TABLE public.delivery_proofs ADD CONSTRAINT delivery_proofs_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL NOT VALID;
ALTER TABLE public.delivery_proofs VALIDATE CONSTRAINT delivery_proofs_order_id_fkey;
CREATE INDEX IF NOT EXISTS delivery_proofs_order_id_idx ON public.delivery_proofs (order_id);
