'use client'
// "Quem vende" na v4 (seção Dados da loja): nome ou razão social, CPF ou CNPJ e endereço de atendimento (Decreto 7.962/2013), e a
// declaração de licenças para produtos regulados. Usa as mesmas funções do módulo legal da v3 (a conta do documento fica no banco).
import { useEffect, useState } from 'react'
import { ensureLegal } from '@/components/legal/LegalHost'
import { docValid, fetchMyLegal, fetchStoreSeller, formatDoc, saveStoreSeller } from '@/modules/legal'
import { toast } from '@/lib/toast'
import { Esqueleto } from '@/v4/Esqueleto'

const LARANJA = '#f97316'

export default function QuemVendeV4({ storeId, cor }: { storeId: string; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const [carregando, setCarregando] = useState(true)
    const [tipo, setTipo] = useState<'cpf' | 'cnpj'>('cnpj')
    const [doc, setDoc] = useState('')
    const [nome, setNome] = useState('')
    const [endereco, setEndereco] = useState('')
    const [publico, setPublico] = useState<string | null>(null)
    const [ocupado, setOcupado] = useState(false)
    const [licencasEm, setLicencasEm] = useState<string | null>(null)

    useEffect(() => {
        let vivo = true
        Promise.all([fetchStoreSeller(storeId), fetchMyLegal(storeId)]).then(([s, l]) => {
            if (!vivo) return
            if (s && s.name) { setTipo(s.docType); setDoc(formatDoc(s.docType, s.doc)); setNome(s.name); setEndereco(s.address); setPublico(s.docPublic) }
            setLicencasEm(l?.store_regulated?.accepted ? l.store_regulated.acceptedAt : null)
            setCarregando(false)
        })
        return () => { vivo = false }
    }, [storeId])

    const docOk = docValid(tipo, doc)
    const podeSalvar = docOk && nome.trim().length >= 2 && endereco.trim().length >= 5 && !ocupado

    const salvar = async () => {
        setOcupado(true)
        try {
            const pub = await saveStoreSeller(storeId, { name: nome.trim(), docType: tipo, doc, address: endereco.trim() })
            setPublico(pub)
            toast.success('Dados de quem vende salvos')
        } catch (e: any) {
            toast.error(e?.message || 'Não deu para salvar')
        } finally {
            setOcupado(false)
        }
    }

    const declarar = async () => {
        if (await ensureLegal('store_regulated', storeId)) {
            const l = await fetchMyLegal(storeId)
            setLicencasEm(l?.store_regulated?.acceptedAt || new Date().toISOString())
        }
    }

    if (carregando) return <Esqueleto className="h-[260px] w-full rounded-3xl" />

    const campo = { background: cor.borda, color: cor.texto }
    return (
        <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
            <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Quem vende</p>
            <p className="text-[12.5px] font-semibold" style={{ color: cor.sub }}>
                A lei do comércio eletrônico (Decreto 7.962/2013) pede que o cliente saiba quem vende: nome ou razão social, CPF ou CNPJ e endereço. Aparece na página da loja: o CNPJ inteiro; o CPF só em parte.
            </p>

            <div className="grid grid-cols-2 gap-2">
                {(['cnpj', 'cpf'] as const).map((t) => {
                    const on = tipo === t
                    return (
                        <button key={t} type="button" aria-pressed={on} onClick={() => { setTipo(t); setDoc(formatDoc(t, doc)) }}
                            className="h-10 rounded-full text-[13px] font-black" style={on ? { background: `linear-gradient(135deg, ${LARANJA}, #dc2626)`, color: '#ffffff' } : campo}>
                            {t === 'cnpj' ? 'Tenho CNPJ' : 'Vendo com CPF'}
                        </button>
                    )
                })}
            </div>

            <label className="flex flex-col gap-1">
                <span className="text-[11.5px] font-black" style={{ color: cor.texto }}>{tipo === 'cnpj' ? 'CNPJ' : 'CPF'}</span>
                <input value={doc} onChange={(e) => setDoc(formatDoc(tipo, e.target.value))} inputMode="numeric" placeholder={tipo === 'cnpj' ? '00.000.000/0000-00' : '000.000.000-00'} className="h-11 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
                {doc && !docOk && <span className="text-[11.5px] font-bold" style={{ color: '#dc2626' }}>Confira os números: este {tipo.toUpperCase()} não é válido.</span>}
            </label>
            <label className="flex flex-col gap-1">
                <span className="text-[11.5px] font-black" style={{ color: cor.texto }}>{tipo === 'cnpj' ? 'Razão social' : 'Seu nome completo'}</span>
                <input value={nome} onChange={(e) => setNome(e.target.value.slice(0, 120))} className="h-11 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
            </label>
            <label className="flex flex-col gap-1">
                <span className="text-[11.5px] font-black" style={{ color: cor.texto }}>Endereço de atendimento</span>
                <input value={endereco} onChange={(e) => setEndereco(e.target.value.slice(0, 200))} placeholder="Rua, número, bairro, cidade/UF" className="h-11 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
            </label>

            {publico && <p className="text-[12px] font-bold" style={{ color: '#16a34a' }}>Na página da loja: {nome} · {publico}</p>}
            <button type="button" onClick={salvar} disabled={!podeSalvar}
                className="h-11 rounded-full text-[13.5px] font-black text-white disabled:opacity-40" style={{ background: `linear-gradient(135deg, ${LARANJA}, #dc2626)` }}>
                {ocupado ? 'Salvando…' : 'Salvar quem vende'}
            </button>

            <div className="rounded-2xl p-3.5" style={{ background: cor.borda }}>
                <p className="text-[12.5px] font-black">Vende remédio, bebida alcoólica, gás ou tabaco?</p>
                {licencasEm ? (
                    <p className="text-[12px] font-semibold mt-1" style={{ color: '#16a34a' }}>Você declarou que tem as licenças em {new Date(licencasEm).toLocaleDateString('pt-BR')}.</p>
                ) : (
                    <>
                        <p className="text-[12px] font-semibold mt-1" style={{ color: cor.sub }}>Esses produtos exigem licença (vigilância sanitária, ANP) e não podem ser vendidos a menores. Declare que sua loja segue as regras.</p>
                        <button type="button" onClick={declarar} className="mt-2 h-9 px-4 rounded-full text-[12.5px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Ver e declarar</button>
                    </>
                )}
            </div>
        </section>
    )
}
