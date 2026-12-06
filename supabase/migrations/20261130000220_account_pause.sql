-- PAUSAR CONTA (decisão do dono, 04/12/2026).
-- Conta pausada = como se tivesse sido excluída para os OUTROS: o perfil não abre, não aparece em busca, lista, radar nem
-- por link. O dono continua logado e pode despausar quando quiser (o painel dele segue funcionando).
--
-- Como: o próprio `profiles.is_active` já é o interruptor de visibilidade de TODAS as leituras públicas do app (as RPCs de
-- busca, feed, outdoor, radar e ranking já filtram `is_active AND NOT is_blocked`). Pausar = is_active false.
-- Duas coisas novas:
--   1) `profiles.paused_at` — marca que a PRÓPRIA pessoa pausou. Só assim o despausar liga a conta de novo: se o iUser
--      desativou a conta (is_active false sem paused_at), a pessoa NÃO consegue ligar sozinha.
--   2) a leitura de `profiles` (RLS) deixa de devolver linhas inativas, exceto a própria. Assim a página do perfil de
--      quem pausou também não abre para ninguém, nem pelo navegador (antes a política era `USING (true)`).
-- 3) TUDO do dono some junto: lojas, produtos/serviços/publicações/digitais (products) e flashes. Como há várias políticas
--    de leitura permissivas (USING true) em products, a regra entra como RESTRICTIVE: ela é somada a todas (E), então vale
--    mesmo com as outras. A regra não chama função (não há "oráculo" de existência): usa o próprio RLS de profiles, que já
--    esconde contas inativas de quem não é o dono.
-- Quem muda é SÓ a função `set_account_paused` (o app não escreve is_active nem paused_at: continuam fora da lista de
-- colunas graváveis). Rollback: supabase/rollbacks/account_pause_rollback.sql

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS paused_at timestamptz;
COMMENT ON COLUMN public.profiles.paused_at IS 'Quando a PRÓPRIA pessoa pausou a conta (NULL = não pausou). Privada: só a função set_account_paused e o dono (my_profile) veem.';

-- Leitura: conta inativa (pausada ou desativada) some para todo mundo, menos para o próprio dono.
DROP POLICY IF EXISTS profiles_select_public_columns ON public.profiles;
CREATE POLICY profiles_select_public_columns ON public.profiles FOR SELECT TO anon, authenticated
    USING (is_active IS NOT FALSE OR auth.uid() = id);

CREATE OR REPLACE FUNCTION public.set_account_paused(p_paused boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_uid    uuid := auth.uid();
    v_active boolean;
    v_paused timestamptz;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Entre na sua conta para pausar.' USING ERRCODE = '42501';
    END IF;

    SELECT p.is_active, p.paused_at INTO v_active, v_paused
    FROM public.profiles p WHERE p.id = v_uid FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Perfil não encontrado.' USING ERRCODE = 'P0002';
    END IF;

    IF p_paused THEN
        -- já inativa (pausada por ela ou desativada pelo iUser): nada a fazer
        IF v_active IS FALSE THEN
            RETURN jsonb_build_object('paused', true);
        END IF;
        UPDATE public.profiles SET is_active = false, paused_at = now() WHERE id = v_uid;
        RETURN jsonb_build_object('paused', true);
    END IF;

    -- despausar
    IF v_active IS NOT FALSE THEN
        RETURN jsonb_build_object('paused', false);
    END IF;
    IF v_paused IS NULL THEN
        RAISE EXCEPTION 'Sua conta foi desativada pelo iUser. Fale com o suporte para reativá-la.'
            USING ERRCODE = '42501', HINT = 'account_deactivated';
    END IF;
    UPDATE public.profiles SET is_active = true, paused_at = NULL WHERE id = v_uid;
    RETURN jsonb_build_object('paused', false);
END $$;

REVOKE ALL ON FUNCTION public.set_account_paused(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_account_paused(boolean) TO authenticated;

-- ---- conteúdo do dono pausado (3) ----
DROP POLICY IF EXISTS stores_account_live ON public.stores;
CREATE POLICY stores_account_live ON public.stores AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING (owner_id IS NULL OR auth.uid() = owner_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = owner_id));

DROP POLICY IF EXISTS products_account_live ON public.products;
CREATE POLICY products_account_live ON public.products AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING (
        auth.uid() = owner_id
        OR (
            (owner_id IS NULL OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = owner_id))
            AND (store_id IS NULL OR EXISTS (SELECT 1 FROM public.stores s WHERE s.id = store_id))
        )
    );

DROP POLICY IF EXISTS flashes_account_live ON public.flashes;
CREATE POLICY flashes_account_live ON public.flashes AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING (author_id IS NULL OR auth.uid() = author_id OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = author_id));
