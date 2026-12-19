'use client'
// "Todas as pessoas do iUser" na v4 (/homepage/todas-as-pessoas): a lista completa (mais novas primeiro), em grade de 3 colunas, com busca
// por nome ou @ e "Ver mais" de 30 em 30. Mesma consulta da v3 (loadAllPeople). Vem do "Ver todas" de "Novos por aqui".
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft, Search } from 'lucide-react'
import FrameV4 from '@/v4/screens/FrameV4'
import { useTheme } from '@/app/contexts/theme'
import { avatarOf, loadAllPeople } from '@/modules/people/load'
import type { Person } from '@/modules/people/domain'
import { Esqueleto } from '@/v4/Esqueleto'

const PAGINA = 30

export default function TodasPessoasV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const [busca, setBusca] = useState('')
    const [termo, setTermo] = useState('')
    const [pessoas, setPessoas] = useState<Person[] | null>(null)
    const [mais, setMais] = useState(true)
    const [ocupado, setOcupado] = useState(false)

    // a busca espera a pessoa parar de digitar
    useEffect(() => {
        const t = setTimeout(() => setTermo(busca.trim()), 300)
        return () => clearTimeout(t)
    }, [busca])

    useEffect(() => {
        let vivo = true
        setPessoas(null)
        setMais(true)
        loadAllPeople({ offset: 0, limit: PAGINA, q: termo })
            .then((r) => { if (vivo) { setPessoas(r); setMais(r.length === PAGINA) } })
            .catch(() => { if (vivo) setPessoas([]) })
        return () => { vivo = false }
    }, [termo])

    const verMais = async () => {
        if (!pessoas || ocupado) return
        setOcupado(true)
        try {
            const r = await loadAllPeople({ offset: pessoas.length, limit: PAGINA, q: termo })
            setPessoas([...pessoas, ...r])
            setMais(r.length === PAGINA)
        } finally {
            setOcupado(false)
        }
    }

    const texto = pessoas === null ? 'Carregando…' : pessoas.length === 0 ? 'Ninguém encontrado'
        : `${pessoas.length}${mais ? '+' : ''} ${pessoas.length === 1 ? 'pessoa' : 'pessoas'}${termo ? ' encontradas' : ' no iUser'}`

    return (
        <FrameV4>
            <div className="flex items-center gap-3 mt-2 mb-3">
                <button type="button" onClick={() => router.back()} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}>
                    <ChevronLeft size={20} />
                </button>
                <p className="text-[18px] font-black flex-1">Todas as pessoas</p>
            </div>

            <div className="flex items-center gap-2 h-11 rounded-2xl px-3.5 mb-3" style={{ background: cor.cinza }}>
                <Search size={16} style={{ color: cor.sub }} />
                <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar por nome ou @..." className="flex-1 min-w-0 bg-transparent outline-none text-[14px]" style={{ color: cor.texto }} />
            </div>

            <p className="text-[12px] font-semibold mb-3" style={{ color: cor.sub }}>{texto}</p>

            {pessoas === null ? (
                <div className="grid grid-cols-3 gap-2.5">{Array.from({ length: 6 }).map((_, i) => <Esqueleto key={i} className="h-[128px] w-full rounded-2xl" />)}</div>
            ) : (
                <>
                    <div className="grid grid-cols-3 gap-2.5">
                        {pessoas.map((p) => {
                            const img = avatarOf(p.avatarPath)
                            return (
                                <button key={p.id} type="button" onClick={() => router.push(`/${p.slug}`)} className="rounded-2xl p-3 flex flex-col items-center gap-2 text-center active:scale-95 transition" style={{ background: cor.cinza }}>
                                    {img ? (
                                        <img src={img} alt="" className="w-16 h-16 rounded-full object-cover" />
                                    ) : (
                                        <span className="w-16 h-16 rounded-full flex items-center justify-center text-[20px] font-black" style={{ background: cor.borda, color: cor.texto }}>{(p.name || '?').charAt(0).toUpperCase()}</span>
                                    )}
                                    <span className="w-full min-w-0">
                                        <span className="block text-[12.5px] font-black leading-tight truncate">{p.name}</span>
                                        <span className="block text-[11px] font-semibold truncate" style={{ color: cor.sub }}>@{p.slug}</span>
                                    </span>
                                </button>
                            )
                        })}
                    </div>
                    {mais && (
                        <button type="button" onClick={verMais} disabled={ocupado} className="w-full mt-4 h-11 rounded-full text-[13px] font-black active:scale-95 disabled:opacity-60" style={{ background: cor.borda, color: cor.texto }}>
                            {ocupado ? 'Carregando…' : 'Ver mais pessoas'}
                        </button>
                    )}
                </>
            )}
        </FrameV4>
    )
}
