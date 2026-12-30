'use client'
// O Pix para receber, dentro do cadastro do veículo (v4): obrigatório (migration ...254). A chave é gravada junto com o veículo por
// `salvarPix`; já cadastrada, mostra só a chave mascarada e "Trocar". O banco confere o formato e guarda com a autorização da pessoa.
import { useCallback, useEffect, useState } from 'react'
import { Check, Lock } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useThemeV4 } from '@/lib/useThemeV4'
import { PIX_TYPE_LABEL } from '@/modules/delivery-search'
import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'

const TIPOS: { id: string; nome: string; exemplo: string; teclado: 'text' | 'email' | 'tel' | 'numeric' }[] = [
    { id: 'phone', nome: 'Celular', exemplo: '(69) 99999-9999', teclado: 'tel' },
    { id: 'cpf', nome: 'CPF', exemplo: '000.000.000-00', teclado: 'numeric' },
    { id: 'email', nome: 'E-mail', exemplo: 'voce@email.com', teclado: 'email' },
    { id: 'random', nome: 'Aleatória', exemplo: 'Cole a chave aqui', teclado: 'text' },
    { id: 'cnpj', nome: 'CNPJ', exemplo: '00.000.000/0000-00', teclado: 'numeric' },
]

interface Situacao { registered: boolean; type: string | null; masked: string | null }

/** O estado do Pix do motorista. `cadastrado` é null enquanto não se sabe (carregando ou falha): nesse caso ninguém é barrado pela tela, o banco confere. */
export function usePixRecebimento(userId: string | null | undefined) {
    const [situacao, setSituacao] = useState<Situacao | null>(null)
    const [tipo, setTipo] = useState('phone')
    const [chave, setChave] = useState('')
    const [trocando, setTrocando] = useState(false)
    useEffect(() => {
        if (!userId) { setSituacao(null); return }
        let vivo = true
        supabase.rpc('get_my_payout_status').then(({ data, error }) => { if (vivo && !error) setSituacao(data as Situacao) })
        return () => { vivo = false }
    }, [userId])
    /** Grava a chave digitada; true = pode seguir (gravou, ou não havia nada a gravar) */
    const salvarPix = useCallback(async (): Promise<boolean> => {
        if (!chave.trim()) return true
        const { data, error } = await supabase.rpc('set_my_payout_pix', { p_type: tipo, p_key: chave.trim(), p_consent: true })
        if (error) {
            toast.error(error.hint === 'invalid_pix' ? `Essa chave Pix não parece um ${TIPOS.find((t) => t.id === tipo)?.nome.toLowerCase()} válido. Confira.` : error.message)
            return false
        }
        setSituacao(data as Situacao); setChave(''); setTrocando(false)
        return true
    }, [chave, tipo])
    return { situacao, cadastrado: situacao ? situacao.registered : null, tipo, setTipo, chave, setChave, trocando, setTrocando, salvarPix }
}

export default function PixRecebimentoV4({ pix }: { pix: ReturnType<typeof usePixRecebimento> }) {
    const { colors } = useThemeV4()
    const { situacao, tipo, setTipo, chave, setChave, trocando, setTrocando } = pix
    const atual = TIPOS.find((t) => t.id === tipo) ?? TIPOS[0]
    if (situacao?.registered && !trocando) return (
        <div id="cad-pix" className="flex items-center gap-3 scroll-mt-28">
            <span className="h-9 w-9 rounded-full flex-shrink-0 flex items-center justify-center" style={{ background: '#16a34a' }}><Check size={18} strokeWidth={3} color="#ffffff" /></span>
            <span className="min-w-0 flex-1 flex flex-col">
                <span className="text-sm font-black" style={{ color: colors.textPrimary }}>Pix para receber</span>
                <span className="text-xs font-semibold truncate" style={{ color: colors.textSecondary }}>{PIX_TYPE_LABEL[situacao.type || ''] || 'Chave'} {situacao.masked}</span>
            </span>
            <button type="button" onClick={() => setTrocando(true)} className="h-10 px-3 text-xs font-black underline underline-offset-2 flex-shrink-0" style={{ color: '#f97316' }}>Trocar</button>
        </div>
    )
    return (
        <div id="cad-pix" className="flex flex-col gap-2 scroll-mt-28">
            <div className="flex items-start justify-between gap-2">
                <span className="min-w-0 flex flex-col">
                    <span className="text-sm font-black" style={{ color: colors.textPrimary }}>Pix para receber{trocando ? '' : ' (obrigatório)'}</span>
                    <span className="text-xs font-semibold" style={{ color: colors.textSecondary }}>É por esta chave que os passageiros e as lojas pagam você.</span>
                </span>
                {trocando && <button type="button" onClick={() => { setTrocando(false); setChave('') }} className="h-10 px-2 text-xs font-black underline underline-offset-2 flex-shrink-0" style={{ color: colors.textSecondary }}>Cancelar</button>}
            </div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tipo da chave Pix">
                {TIPOS.map((t) => (
                    <button key={t.id} type="button" role="radio" aria-checked={t.id === tipo} onClick={() => { setTipo(t.id); setChave('') }} className="h-9 px-3 rounded-full text-xs font-black"
                        style={t.id === tipo ? { background: DEGRADE_LARANJA_VERMELHO, color: '#ffffff' } : { background: colors.background, color: colors.textSecondary, border: `1px solid ${colors.border}` }}>{t.nome}</button>
                ))}
            </div>
            <input value={chave} onChange={(e) => setChave(e.target.value)} placeholder={atual.exemplo} inputMode={atual.teclado} type={atual.id === 'email' ? 'email' : 'text'} autoComplete="off" aria-label={`Sua chave Pix (${atual.nome})`}
                className="w-full h-12 px-4 rounded-full text-base font-semibold outline-none" style={{ background: colors.background, color: colors.textPrimary, border: `1px solid ${colors.border}` }} />
            <span className="flex items-start gap-1.5 text-[11px] font-semibold" style={{ color: colors.textSecondary }}>
                <Lock size={13} className="flex-shrink-0 mt-0.5" /> Ao salvar, você autoriza mostrar a chave só a quem vai pagar você: o passageiro da corrida por Pix ou a loja da entrega.
            </span>
        </div>
    )
}
