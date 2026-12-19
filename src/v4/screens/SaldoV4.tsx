'use client'
// Saldo iUser na v4 (/homepage/convidados): total ganho, quanto dá para sacar (saque por Pix), as missões do nível atual e a rede de
// convidados. Os números vêm das funções do banco (gamification_status, gamification_cashout, get_my_referrals); aqui só se mostra.
// A aba Extrato (saldo, saque por Pix e lançamentos) está em ExtratoSaldoV4. Comissões = esta mesma página (/comissoes redireciona).
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { supabase } from '@/lib/supabase/client'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { toast } from '@/lib/toast'
import { Esqueleto } from '@/v4/Esqueleto'
import ExtratoSaldoV4 from '@/v4/screens/ExtratoSaldoV4'
import { gamificationTotals, missoesPendentes, type GamificationStatus } from '@/modules/gamification/status'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'
const brl = (cents: number) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const PIX_TIPOS = [{ id: 'cpf', label: 'CPF' }, { id: 'cnpj', label: 'CNPJ' }, { id: 'email', label: 'E-mail' }, { id: 'phone', label: 'Telefone' }, { id: 'random', label: 'Chave aleatória' }]
type Pessoa = { name: string | null; profileSlug: string | null; avatar_url: string | null; plano_ativo: string | null; pos_gasto_cents: number; ganho_cents: number }
type Aba = 'missoes' | 'extrato' | 'rede'

export default function SaldoV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading: perfilCarregando } = useProfile()
    const [st, setSt] = useState<GamificationStatus | null | undefined>(undefined)
    const [aba, setAba] = useState<Aba>('missoes')
    const [chave, setChave] = useState('')
    const [tipoChave, setTipoChave] = useState('cpf')
    // CPF/CNPJ não é pedido no cadastro: a conta que ainda não tem um informa aqui, na hora de sacar
    const [temCpf, setTemCpf] = useState<boolean | null>(null)
    const [cpfSaque, setCpfSaque] = useState('')
    const [ocupado, setOcupado] = useState(false)
    const [pessoas, setPessoas] = useState<Pessoa[] | null>(null)
    const [ganhoRede, setGanhoRede] = useState(0)

    const carregar = useCallback(async () => {
        const { data, error } = await supabase.rpc('gamification_status')
        setSt(!error && data ? (data as GamificationStatus) : null)
    }, [])

    useEffect(() => {
        if (perfilCarregando) return
        if (!userId) { setSt(null); return }
        void carregar()
    }, [userId, perfilCarregando, carregar])

    useEffect(() => {
        if (aba !== 'rede' || !userId) return
        let vivo = true
        supabase.rpc('get_my_referrals').then(({ data, error }) => {
            if (!vivo) return
            if (error || !data) { setPessoas([]); return }
            const d = data as { pessoas: Pessoa[]; ganho_total_cents: number }
            setPessoas(d.pessoas ?? [])
            setGanhoRede(d.ganho_total_cents ?? 0)
        })
        return () => { vivo = false }
    }, [aba, userId])

    useEffect(() => {
        if (!userId) return
        let vivo = true
        supabase.from('my_profile').select('cpf_cnpj').maybeSingle().then(({ data }) => {
            if (vivo) setTemCpf(!!(data as { cpf_cnpj?: string | null } | null)?.cpf_cnpj)
        })
        return () => { vivo = false }
    }, [userId])

    const sacar = async () => {
        if (!chave.trim()) { toast.error('Informe a chave Pix'); return }
        const cpfLimpo = cpfSaque.replace(/\D/g, '')
        if (temCpf === false && cpfLimpo.length !== 11 && cpfLimpo.length !== 14) {
            toast.error('Informe o seu CPF (11 números) ou CNPJ (14 números) para sacar')
            return
        }
        setOcupado(true)
        const { error } = await supabase.rpc('gamification_cashout', {
            p_pix_key: chave.trim(),
            p_pix_type: tipoChave,
            p_cpf_cnpj: temCpf === false ? cpfLimpo : null,
        })
        setOcupado(false)
        if (error) { toast.error(error.message || 'Não consegui pedir o saque'); return }
        toast.success('Saque pedido. Ele vai para a sua chave Pix depois da conferência.')
        if (temCpf === false) setTemCpf(true)
        setChave('')
        setCpfSaque('')
        void carregar()
    }

    const cartao = { background: cor.cinza }

    if (st === undefined) {
        return (
            <FrameV4>
                <div className="flex flex-col gap-3 mt-4">
                    <Esqueleto className="h-[170px] w-full rounded-3xl" />
                    <Esqueleto className="h-[90px] w-full rounded-3xl" />
                </div>
            </FrameV4>
        )
    }
    if (!userId || st === null) {
        return (
            <FrameV4>
                <div className="mt-6 rounded-3xl p-6 text-center" style={cartao}>
                    <p className="text-[14px] font-black">Entre na sua conta para ver o seu saldo.</p>
                    <button type="button" onClick={() => router.push('/login')} className="mt-3 px-5 py-2.5 rounded-full text-[13px] font-black text-white" style={{ background: GRADIENT }}>Entrar</button>
                </div>
            </FrameV4>
        )
    }

    const t = gamificationTotals(st)
    const pendentes = missoesPendentes(st)
    const podeSacar = t.cashable > 0 && !st.pending_cashout

    return (
        <FrameV4>
            <div className="flex items-center gap-3 mb-3">
                <button type="button" onClick={() => router.back()} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}>
                    <ChevronLeft size={20} />
                </button>
                <p className="text-[18px] font-black">Saldo iUser</p>
            </div>

            {/* cartão do saldo: total, o que dá para sacar e o progresso de cada nível */}
            <section className="relative rounded-3xl p-5" style={{ background: GRADIENT }}>
                <span className="absolute top-3 right-3 text-[11px] font-black text-white px-3 py-1 rounded-full" style={{ background: 'rgba(0,0,0,0.25)' }}>Nível {t.current}</span>
                <p className="text-[30px] font-black leading-none" style={{ color: '#ffffff' }}>{brl(t.total)}</p>
                <p className="text-[12px] font-bold mt-2" style={{ color: 'rgba(255,255,255,0.9)' }}>Saque disponível: {brl(t.cashable)} · cada nível completo vale {brl(t.levelBudget)}</p>
                <div className="flex gap-1 mt-3">
                    {t.levels.map((l) => {
                        const pct = Math.max(0, Math.min(1, l.money / l.budget))
                        return (
                            <div key={l.level} className="flex-1 min-w-0 flex flex-col items-center gap-1.5">
                                <div className="relative w-full h-2.5 rounded-full overflow-hidden" style={{ background: 'rgba(255,255,255,0.25)' }}>
                                    <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct * 100}%`, background: '#ffffff' }} />
                                </div>
                                <span className="text-[9px] font-black leading-none" style={{ color: 'rgba(255,255,255,0.9)' }}>{l.level}</span>
                            </div>
                        )
                    })}
                </div>
                {st.pending_cashout && <p className="text-[12px] font-bold mt-3" style={{ color: 'rgba(255,255,255,0.9)' }}>Você já tem um saque aguardando pagamento.</p>}
                {podeSacar && (
                    <div className="mt-4 flex flex-col gap-2">
                        {temCpf === false && (
                            <input value={cpfSaque} onChange={(e) => setCpfSaque(e.target.value)} inputMode="numeric" placeholder="Seu CPF ou CNPJ (só números)"
                                className="rounded-xl px-3 py-2 text-[13px] outline-none" style={{ background: '#ffffff', color: '#0b0d10' }} />
                        )}
                        <div className="flex gap-2">
                            <select value={tipoChave} onChange={(e) => setTipoChave(e.target.value)} className="rounded-xl px-2 py-2 text-[13px]" style={{ background: '#ffffff', color: '#0b0d10' }}>
                                {PIX_TIPOS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                            </select>
                            <input value={chave} onChange={(e) => setChave(e.target.value)} placeholder="Chave Pix" className="flex-1 min-w-0 rounded-xl px-3 py-2 text-[13px] outline-none" style={{ background: '#ffffff', color: '#0b0d10' }} />
                        </div>
                        <button type="button" onClick={sacar} disabled={ocupado} className="self-start px-4 py-2 rounded-xl text-[13px] font-black disabled:opacity-60" style={{ background: '#ffffff', color: '#dc2626' }}>
                            {ocupado ? 'Pedindo…' : `Sacar ${brl(t.cashable)} por Pix`}
                        </button>
                    </div>
                )}
            </section>

            {/* abas: missões do nível e a rede de convidados */}
            <div className="flex gap-1.5 mt-4">
                {([['missoes', 'Missões'], ['extrato', 'Extrato'], ['rede', 'Convidados']] as const).map(([k, rotulo]) => (
                    <button key={k} type="button" onClick={() => setAba(k)} aria-pressed={aba === k}
                        className="h-9 px-4 rounded-full text-[13px] font-black transition active:scale-95"
                        style={aba === k ? { background: LARANJA, color: '#ffffff' } : { background: cor.borda, color: cor.texto }}>
                        {rotulo}
                    </button>
                ))}
            </div>

            {aba === 'missoes' && (
                <div className="mt-3 flex flex-col gap-2">
                    <p className="text-[11px] font-black uppercase tracking-wider px-1" style={{ color: cor.sub }}>Missões do nível {t.current}</p>
                    <button type="button" onClick={() => router.push('/homepage/missoes')} className="h-10 rounded-2xl text-[12.5px] font-black" style={{ background: cor.borda, color: cor.texto }}>Ver todas as missões e o XP de hoje</button>
                    {pendentes.length === 0 ? (
                        <div className="rounded-2xl p-4 text-center" style={cartao}>
                            <p className="text-[13.5px] font-black">Você fez todas as missões pagas deste nível.</p>
                        </div>
                    ) : pendentes.map((m) => (
                        <div key={m.code} className="flex items-center gap-3 rounded-2xl p-3" style={cartao}>
                            <span className="min-w-0 flex-1 text-[13.5px] font-black leading-tight">{m.label}</span>
                            <span className="text-[12px] font-black flex-shrink-0" style={{ color: LARANJA }}>{brl(m.amount_cents)}</span>
                        </div>
                    ))}
                </div>
            )}

            {aba === 'extrato' && userId && <ExtratoSaldoV4 cor={cor} cartao={cartao} userId={userId} />}

            {aba === 'rede' && (
                <div className="mt-3 flex flex-col gap-2">
                    <div className="rounded-2xl p-4" style={cartao}>
                        <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Você já ganhou com sua rede</p>
                        <p className="text-[22px] font-black" style={{ color: '#16a34a' }}>{brl(ganhoRede)}</p>
                    </div>
                    {pessoas === null ? (
                        <Esqueleto className="h-[72px] w-full rounded-2xl" />
                    ) : pessoas.length === 0 ? (
                        <p className="text-[13px] font-semibold text-center py-6" style={{ color: cor.sub }}>Você ainda não trouxe ninguém. Quando alguém entrar pelo seu convite, aparece aqui.</p>
                    ) : pessoas.map((p, i) => (
                        <div key={`${p.profileSlug ?? i}`} className="flex items-center gap-3 rounded-2xl p-3" style={cartao}>
                            <span className="w-11 h-11 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-[14px] font-black" style={{ background: '#e5e7eb', color: '#374151' }}>
                                {p.avatar_url ? <img src={p.avatar_url} alt="" className="w-full h-full object-cover" /> : (p.name?.[0] ?? '?').toUpperCase()}
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="block text-[14px] font-black truncate">{p.name ?? 'Sem nome'}</span>
                                <span className="block text-[11.5px] font-semibold truncate" style={{ color: cor.sub }}>{p.plano_ativo ? `Plano: ${p.plano_ativo}` : 'Ainda sem plano'} · gastou no pós {brl(p.pos_gasto_cents)}</span>
                            </span>
                            <span className="text-right flex-shrink-0">
                                <span className="block text-[10px] font-black uppercase" style={{ color: cor.sub }}>Você ganhou</span>
                                <span className="block text-[14px] font-black" style={{ color: p.ganho_cents > 0 ? '#16a34a' : cor.sub }}>{brl(p.ganho_cents)}</span>
                            </span>
                        </div>
                    ))}
                </div>
            )}
        </FrameV4>
    )
}
