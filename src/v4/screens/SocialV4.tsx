'use client'
// Social da v4 (/homepage/social), aba "Agora no mundo", remodelada a partir do /social da v3 (SocialScreen).
// Mesmas cargas de modules/people (melhores perfis, novos, perto de você, locais, serviços, comunidades) e modules/flash (Flash e publicações).
// As abas "Quem eu sigo" e "Quem me segue" ainda estão na v3 — entram na próxima etapa.
import { useEffect, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useRouter } from '@/v4/useRouterV4'
import { Search, X, Heart, MessageCircle, Star, MapPin, Users, Wrench, Globe, Trophy, UserPlus, Radar } from 'lucide-react'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { flashGradient, type FlashItem } from '@/modules/flash'
import {
    avatarOf, loadCommunities, loadFlashes, loadNearbyPeople, loadNewPeople, loadPlaces, loadServiceProviders, loadTopPeople,
    searchPeople, type CommunityCard, type Person, type Place,
} from '@/modules/people'
import { Esqueleto } from '../Esqueleto'
import FrameV4 from './FrameV4'

const LARANJA = '#f97316'
const GRADIENT = 'linear-gradient(135deg, #f97316, #dc2626)'

// Uma seção que carrega sozinha e some se vier vazia (o mesmo jeito da v3)
function useSecao<T>(carregar: () => Promise<T[]>, deps: unknown[] = []) {
    const [itens, setItens] = useState<T[] | null>(null)
    useEffect(() => {
        let vivo = true
        setItens(null)
        carregar().then((r) => { if (vivo) setItens(r) }).catch(() => { if (vivo) setItens([]) })
        return () => { vivo = false }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, deps)
    return itens
}

function Secao({ titulo, subtitulo, children, vazia, carregando, cor }: {
    titulo: string; subtitulo?: string; children: ReactNode; vazia: boolean; carregando: boolean; cor: { texto: string; sub: string }
}) {
    if (!carregando && vazia) return null
    return (
        <section className="mt-6">
            <div className="px-1 mb-2.5">
                <h2 className="text-[17px] font-black leading-tight" style={{ color: cor.texto }}>{titulo}</h2>
                {subtitulo && <p className="text-[12px] font-semibold mt-0.5" style={{ color: cor.sub }}>{subtitulo}</p>}
            </div>
            {carregando ? (
                <div className="flex gap-3 overflow-hidden">{[0, 1, 2].map((i) => <Esqueleto key={i} className="h-[120px] w-[140px] flex-shrink-0 rounded-2xl" />)}</div>
            ) : children}
        </section>
    )
}

function Foto({ path, nome, tam = 56 }: { path: string | null; nome: string; tam?: number }) {
    const url = avatarOf(path)
    return (
        <span className="rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-white font-black" style={{ width: tam, height: tam, background: GRADIENT, fontSize: tam * 0.36 }}>
            {url ? <img src={url} alt="" className="w-full h-full object-cover" /> : nome.charAt(0).toUpperCase()}
        </span>
    )
}

export default function SocialV4() {
    const router = useRouter()
    const tema = useTheme((s) => s.current)
    const claro = tema === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId } = useProfile()

    const [busca, setBusca] = useState('')
    const [buscaAtiva, setBuscaAtiva] = useState('')
    useEffect(() => {
        const t = setTimeout(() => setBuscaAtiva(busca.trim()), 300)
        return () => clearTimeout(t)
    }, [busca])

    const flashes = useSecao<FlashItem>(() => loadFlashes(12, 'all'))
    const melhores = useSecao<Person>(() => loadTopPeople(12))
    const novos = useSecao<Person>(() => loadNewPeople(14))
    const perto = useSecao<Person>(() => loadNearbyPeople(null, userId, 12), [userId])
    const locais = useSecao<Place>(() => loadPlaces(8))
    const servicos = useSecao<Person>(() => loadServiceProviders(10))
    const comunidades = useSecao<CommunityCard>(() => loadCommunities(8))
    const resultados = useSecao<Person>(() => (buscaAtiva.length >= 2 ? searchPeople(buscaAtiva, 20) : Promise.resolve([])), [buscaAtiva])

    const pessoaCard = (p: Person) => (
        <Link key={p.id} href={`/${p.slug}`} className="flex flex-col items-center gap-2 rounded-2xl p-3 w-[124px] flex-shrink-0 transition active:scale-[0.98]" style={{ background: cor.cinza }}>
            <Foto path={p.avatarPath} nome={p.name} tam={56} />
            <span className="w-full text-center text-[12.5px] font-black truncate" style={{ color: cor.texto }}>{p.name}</span>
            <span className="w-full text-center text-[11px] font-semibold truncate" style={{ color: cor.sub }}>
                {p.distanceKm != null ? `${p.distanceKm < 1 ? `${Math.round(p.distanceKm * 1000)} m` : `${p.distanceKm.toFixed(1)} km`}` : `${p.points} pts`}
            </span>
        </Link>
    )

    const fileira = (children: ReactNode) => <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4" style={{ scrollbarWidth: 'none' }}>{children}</div>

    return (
        <FrameV4>
            {/* busca */}
            <div className="flex flex-col gap-3">
                <h1 className="text-[22px] font-black tracking-tight px-1">Social</h1>
                <label className="flex items-center gap-2 h-12 rounded-full px-4" style={{ background: cor.cinza, border: `1px solid ${cor.borda}` }}>
                    <Search size={18} style={{ color: cor.sub }} />
                    <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pessoas pelo nome ou @"
                        className="flex-1 bg-transparent outline-none text-[14.5px]" style={{ color: cor.texto }} />
                    {busca && <button onClick={() => setBusca('')} aria-label="Limpar busca" className="w-8 h-8 rounded-full flex items-center justify-center" style={{ color: cor.sub }}><X size={16} /></button>}
                </label>
            </div>

            {buscaAtiva.length >= 2 ? (
                <section className="mt-5">
                    <p className="px-1 mb-2 text-[12px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Resultados</p>
                    {resultados === null ? (
                        <div className="flex flex-col gap-2">{[0, 1, 2].map((i) => <Esqueleto key={i} className="h-[64px] w-full rounded-2xl" />)}</div>
                    ) : resultados.length === 0 ? (
                        <p className="px-1 text-[13px]" style={{ color: cor.sub }}>Nenhuma pessoa encontrada para &quot;{buscaAtiva}&quot;.</p>
                    ) : (
                        <div className="flex flex-col gap-2">
                            {resultados.map((p) => (
                                <Link key={p.id} href={`/${p.slug}`} className="flex items-center gap-3 rounded-2xl p-3" style={{ background: cor.cinza }}>
                                    <Foto path={p.avatarPath} nome={p.name} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[14px] font-black truncate" style={{ color: cor.texto }}>{p.name}</span>
                                        <span className="block text-[12px] font-semibold truncate" style={{ color: cor.sub }}>@{p.slug}</span>
                                    </span>
                                </Link>
                            ))}
                        </div>
                    )}
                </section>
            ) : (
                <>
                    {/* Flash */}
                    <Secao titulo="Flash" subtitulo="Postagens rápidas de quem está no iUser" vazia={!flashes?.length} carregando={flashes === null} cor={cor}>
                        {fileira((flashes || []).slice(0, 10).map((f) => {
                            const [a, b] = flashGradient(f.id)
                            return (
                                <Link key={f.id} href={`/flash?de=${f.id}`} className="relative w-[128px] h-[210px] rounded-2xl overflow-hidden flex-shrink-0 text-white transition active:scale-[0.98]"
                                    style={{ background: f.mediaUrl ? '#000' : `linear-gradient(160deg, ${a}, ${b})` }}>
                                    {f.mediaUrl && f.mediaType === 'image' && <img src={f.mediaUrl} alt="" className="absolute inset-0 w-full h-full object-cover" />}
                                    <span className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.75), rgba(0,0,0,0) 60%)' }} />
                                    <span className="absolute left-2.5 right-2.5 bottom-2.5">
                                        <span className="block text-[12px] font-black truncate">@{f.authorSlug}</span>
                                        <span className="block text-[11.5px] leading-snug line-clamp-3 opacity-90">{f.content}</span>
                                        <span className="flex items-center gap-1 text-[11px] font-bold mt-1"><Heart size={11} /> {f.likeCount}</span>
                                    </span>
                                </Link>
                            )
                        }))}
                    </Secao>

                    {/* Melhores perfis */}
                    <Secao titulo="Melhores perfis" subtitulo="Os com mais pontos no iUser" vazia={!melhores?.length} carregando={melhores === null} cor={cor}>
                        {fileira((melhores || []).map(pessoaCard))}
                    </Secao>

                    {/* Perto de você */}
                    <Secao titulo="Pessoas perto de você" subtitulo="Quem escolheu aparecer no Radar" vazia={!perto?.length} carregando={perto === null} cor={cor}>
                        {fileira((perto || []).map(pessoaCard))}
                    </Secao>

                    {/* Locais */}
                    <Secao titulo="Locais com mais pessoas" subtitulo="Bairros com mais gente no iUser" vazia={!locais?.length} carregando={locais === null} cor={cor}>
                        {fileira((locais || []).map((l) => (
                            <div key={l.place} className="flex flex-col gap-2 rounded-2xl p-3 w-[168px] flex-shrink-0" style={{ background: cor.cinza }}>
                                <span className="flex items-center gap-1.5 text-[13px] font-black truncate" style={{ color: cor.texto }}><MapPin size={14} style={{ color: LARANJA }} /> {l.place}</span>
                                <span className="text-[11.5px] font-semibold" style={{ color: cor.sub }}>{l.count} {l.count === 1 ? 'pessoa' : 'pessoas'}</span>
                            </div>
                        )))}
                    </Secao>

                    {/* Novos por aqui */}
                    <Secao titulo="Novos por aqui" subtitulo="Entraram há pouco" vazia={!novos?.length} carregando={novos === null} cor={cor}>
                        {fileira((novos || []).map(pessoaCard))}
                    </Secao>

                    {/* Serviços */}
                    <Secao titulo="Quem oferece serviços" subtitulo="Profissionais prontos para te atender" vazia={!servicos?.length} carregando={servicos === null} cor={cor}>
                        <div className="flex flex-col gap-2">
                            {(servicos || []).map((p) => (
                                <Link key={p.id} href={`/${p.slug}`} className="flex items-center gap-3 rounded-2xl p-3" style={{ background: cor.cinza }}>
                                    <Foto path={p.avatarPath} nome={p.name} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[14px] font-black truncate" style={{ color: cor.texto }}>{p.name}</span>
                                        <span className="block text-[12px] font-semibold truncate" style={{ color: cor.sub }}>{p.offers || `@${p.slug}`}</span>
                                    </span>
                                    <Wrench size={16} style={{ color: LARANJA }} />
                                </Link>
                            ))}
                        </div>
                    </Secao>

                    {/* Comunidades */}
                    <Secao titulo="Comunidades" subtitulo="Conversas em grupo sobre o que você gosta" vazia={!comunidades?.length} carregando={comunidades === null} cor={cor}>
                        {fileira((comunidades || []).map((c) => (
                            <Link key={c.id} href={`/comunidade/${c.slug}`} className="flex flex-col gap-2 rounded-2xl p-3 w-[160px] flex-shrink-0" style={{ background: cor.cinza }}>
                                <span className="w-full h-[84px] rounded-xl overflow-hidden flex items-center justify-center" style={{ background: GRADIENT }}>
                                    {c.image ? <img src={c.image} alt="" className="w-full h-full object-cover" /> : <Users size={26} className="text-white" />}
                                </span>
                                <span className="text-[13px] font-black truncate" style={{ color: cor.texto }}>{c.name}</span>
                                {c.city && <span className="text-[11.5px] font-semibold truncate" style={{ color: cor.sub }}>{c.city}</span>}
                            </Link>
                        )))}
                    </Secao>
                </>
            )}

            <div className="mt-8 flex justify-center">
                <button onClick={() => router.push('/homepage/social')} className="h-10 px-5 rounded-full text-[12.5px] font-black" style={{ background: cor.cinza, color: cor.sub }}>
                    Atualizar
                </button>
            </div>
        </FrameV4>
    )
}
