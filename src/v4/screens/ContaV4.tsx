'use client'
// Conta (v4, /homepage/conta): sair, pausar ou despausar o perfil, e excluir a conta. Mesmas ações e regras da v3 (lib/accountPause,
// /api/account/delete com a senha), só a tela é da v4.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { useProfile } from '@/app/contexts/ProfileContext'
import { supabase } from '@/lib/supabase/client'
import { setAccountPaused } from '@/lib/accountPause'
import { callAdminApi } from '@/lib/callAdminApi'
import { toast } from '@/lib/toast'
import FrameV4 from './FrameV4'
import { CabecalhoV4, CartaoV4, TituloSecaoV4 } from './V4Comum'
import { useCoresV4 } from '../paletaV4'

export default function ContaV4() {
    const router = useRouter()
    const { userId, loading } = useProfile()
    const { colors } = useCoresV4()
    const [pausada, setPausada] = useState<boolean | null>(null)
    const [ocupado, setOcupado] = useState(false)
    const [excluir, setExcluir] = useState(false)
    const [senha, setSenha] = useState('')

    useEffect(() => {
        if (!userId) return
        supabase.from('my_profile').select('is_active').eq('id', userId).maybeSingle().then(({ data }) => setPausada(data ? data.is_active === false : false))
    }, [userId])

    const sair = async () => {
        await supabase.auth.signOut()
        router.replace('/')
        setTimeout(() => { window.location.href = '/' }, 100)
    }

    const alternarPausa = async () => {
        if (pausada === null) return
        setOcupado(true)
        try {
            await setAccountPaused(!pausada)
            setPausada(!pausada)
            toast.success(!pausada ? 'Conta pausada. Seu perfil fica oculto até você despausar.' : 'Conta despausada. Seu perfil voltou a aparecer.')
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Não foi possível atualizar sua conta.')
        } finally {
            setOcupado(false)
        }
    }

    const apagarConta = async () => {
        if (!senha) { toast.error('Digite sua senha para confirmar'); return }
        setOcupado(true)
        try {
            await callAdminApi('/api/account/delete', { password: senha })
            await supabase.auth.signOut()
            window.location.href = '/'
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Não foi possível excluir a conta.')
            setOcupado(false)
        }
    }

    const botao = (texto: string, onClick: () => void, cor: string, branco = true) => (
        <button onClick={onClick} disabled={ocupado} className="h-11 w-full rounded-full text-[13.5px] font-black transition active:scale-[0.98] disabled:opacity-60"
            style={{ background: cor, color: branco ? '#ffffff' : colors.textPrimary, border: branco ? 'none' : `1px solid ${colors.border}` }}>{texto}</button>
    )

    return (
        <FrameV4>
            <CabecalhoV4 titulo="Conta" sub="Sair, pausar ou excluir sua conta." />
            {loading ? null : !userId ? (
                <CartaoV4><p className="text-[13px] font-bold" style={{ color: colors.textPrimary }}>Entre na sua conta para ver as opções.</p></CartaoV4>
            ) : (
                <>
                    <TituloSecaoV4>Perfil</TituloSecaoV4>
                    <CartaoV4>
                        <p className="text-[14px] font-black mb-1" style={{ color: colors.textPrimary }}>{pausada ? 'Conta pausada' : 'Conta ativa'}</p>
                        <p className="text-[12.5px] font-semibold mb-3" style={{ color: colors.textSecondary }}>
                            {pausada ? 'Seu perfil está oculto para os outros até você despausar.' : 'Você pode pausar para sumir do app por um tempo, sem perder nada.'}
                        </p>
                        {pausada !== null && botao(pausada ? 'Despausar conta' : 'Pausar conta', alternarPausa, pausada ? '#16a34a' : '#f97316')}
                    </CartaoV4>

                    <TituloSecaoV4>Sessão</TituloSecaoV4>
                    <CartaoV4>
                        {botao('Sair da conta', sair, colors.surface, false)}
                    </CartaoV4>

                    <TituloSecaoV4>Zona de perigo</TituloSecaoV4>
                    <CartaoV4>
                        <p className="text-[14px] font-black mb-1" style={{ color: '#dc2626' }}>Excluir conta</p>
                        <p className="text-[12.5px] font-semibold mb-3" style={{ color: colors.textSecondary }}>Isso apaga sua conta e não tem volta. Para confirmar, digite sua senha.</p>
                        {!excluir ? botao('Quero excluir minha conta', () => setExcluir(true), '#dc2626') : (
                            <div className="flex flex-col gap-2">
                                <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} placeholder="Sua senha" autoComplete="current-password"
                                    className="h-11 rounded-full px-4 text-[14px] outline-none" style={{ background: colors.background, color: colors.textPrimary, border: `1px solid ${colors.border}` }} />
                                {botao('Excluir minha conta', apagarConta, '#dc2626')}
                                {botao('Cancelar', () => { setExcluir(false); setSenha('') }, colors.surface, false)}
                            </div>
                        )}
                    </CartaoV4>
                </>
            )}
        </FrameV4>
    )
}
