'use client'
// Agendar na v4 (/homepage/compromissos/agendar). Tela de escolha do tipo de compromisso, pessoal ou de uma loja, no desenho v4.
// Os fluxos (loja, convidar, somente eu, evento) são os mesmos componentes da v3, abertos a partir daqui. Só a escolha muda de desenho.
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { CalendarDays, ChevronLeft, Lock, Store, User } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import CriarCompromissoLoja from '@/app/(main)/compromissos/agendar/CriarCompromissoLoja'
import CriarCompromissoComAlguem from '@/app/(main)/compromissos/agendar/CriarCompromissoComAlguem'
import CriarCompromissoPessoal from '@/app/(main)/compromissos/agendar/CriarCompromissoPessoal'
import CriarEvento from '@/app/(main)/compromissos/agendar/CriarEvento'
import { Esqueleto } from '@/v4/Esqueleto'

type Fluxo = 'none' | 'loja' | 'com-alguem' | 'pessoal' | 'evento-perfil' | 'convite-loja' | 'evento-loja'

interface Loja { id: string; name: string; storeSlug: string; logo_url: string | null }

function urlPublica(caminho: string | null, bucket: 'avatars' | 'store-logos') {
    if (!caminho) return null
    if (caminho.startsWith('http')) return caminho
    return supabase.storage.from(bucket).getPublicUrl(caminho).data?.publicUrl || null
}

export default function AgendarV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading: carregandoPerfil } = useProfile()
    const [fluxo, setFluxo] = useState<Fluxo>('none')
    const [avatarPessoal, setAvatarPessoal] = useState<string | null>(null)
    const [slugPessoal, setSlugPessoal] = useState<string | null>(null)
    const [lojas, setLojas] = useState<Loja[]>([])
    const [aba, setAba] = useState<string>('pessoal')
    const [carregando, setCarregando] = useState(true)

    useEffect(() => {
        if (carregandoPerfil) return
        if (!userId) { setCarregando(false); return }
        let vivo = true
        Promise.all([
            supabase.from('profiles').select('avatar_url, profileSlug').eq('id', userId).single(),
            supabase.from('stores').select('id, name, storeSlug, logo_url').eq('owner_id', userId).neq('name', 'Meus compromissos'),
        ]).then(([perfil, lojasRes]) => {
            if (!vivo) return
            if (perfil.data) {
                setAvatarPessoal(perfil.data.avatar_url || null)
                setSlugPessoal(perfil.data.profileSlug || null)
            }
            setLojas((lojasRes.data as Loja[]) || [])
            setCarregando(false)
        })
        return () => { vivo = false }
    }, [carregandoPerfil, userId])

    const abas = useMemo(() => [
        { id: 'pessoal', rotulo: slugPessoal ? `@${slugPessoal}` : 'Perfil', foto: urlPublica(avatarPessoal, 'avatars'), icone: 'pessoa' as const },
        ...lojas.map((l) => ({ id: l.id, rotulo: l.name, foto: urlPublica(l.logo_url, 'store-logos'), icone: 'loja' as const })),
    ], [avatarPessoal, slugPessoal, lojas])

    const voltarEscolha = () => setFluxo('none')

    // Fluxos abertos a partir da escolha: são os componentes da v3, com as mesmas props
    if (fluxo === 'loja' || fluxo === 'convite-loja') {
        return <CriarCompromissoLoja onBack={voltarEscolha} context={aba === 'pessoal' ? 'pessoal' : 'loja'} storeId={aba !== 'pessoal' ? aba : undefined} activeFlow={fluxo} myStores={lojas as any} />
    }
    if (fluxo === 'com-alguem') return <CriarCompromissoComAlguem onBack={voltarEscolha} context="pessoal" />
    if (fluxo === 'pessoal') return <CriarCompromissoPessoal onBack={voltarEscolha} context="pessoal" />
    if (fluxo === 'evento-perfil' || fluxo === 'evento-loja') {
        return <CriarEvento onBack={voltarEscolha} context={aba === 'pessoal' ? 'pessoal' : 'loja'} storeId={aba !== 'pessoal' ? aba : undefined} activeFlow={fluxo} myStores={lojas as any} />
    }

    const deLoja = aba !== 'pessoal'

    const opcao = (icone: React.ReactNode, titulo: string, desc: string, cor2: string, onClick: () => void) => (
        <button type="button" onClick={onClick} className="flex items-center gap-3.5 p-4 rounded-2xl text-left active:scale-[0.98] transition" style={{ background: cor.cinza }}>
            <span className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0 text-white" style={{ background: cor2 }}>{icone}</span>
            <span className="min-w-0">
                <span className="block text-[14px] font-black" style={{ color: cor.texto }}>{titulo}</span>
                <span className="block text-[12px] font-semibold mt-0.5" style={{ color: cor.sub }}>{desc}</span>
            </span>
        </button>
    )

    return (
        <div className="flex flex-col gap-4 pb-6">
            <div className="flex items-center gap-3 pt-2">
                <button type="button" onClick={() => router.back()} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza }}>
                    <ChevronLeft size={20} />
                </button>
                <p className="text-[18px] font-black">Agendar</p>
            </div>

            {carregando ? <Esqueleto className="h-[60px] w-full rounded-2xl" /> : (
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
                    {abas.map((a) => {
                        const ativa = a.id === aba
                        return (
                            <button key={a.id} type="button" onClick={() => { setAba(a.id); setFluxo('none') }}
                                className="flex items-center gap-2 h-11 pl-1.5 pr-4 rounded-full flex-shrink-0 text-[13px] font-black transition"
                                style={ativa ? { background: '#f97316', color: '#fff' } : { background: cor.cinza, color: cor.texto }}>
                                <span className="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: ativa ? 'rgba(255,255,255,0.25)' : cor.borda }}>
                                    {a.foto ? <img src={a.foto} alt="" className="w-full h-full object-cover" /> : (a.icone === 'loja' ? <Store size={15} /> : <User size={15} />)}
                                </span>
                                <span className="max-w-[160px] truncate">{a.rotulo}</span>
                            </button>
                        )
                    })}
                </div>
            )}

            <section className="rounded-3xl p-5 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Escolha o tipo</p>
                {!deLoja ? (
                    <>
                        {opcao(<Store size={18} />, 'Agendar em loja', 'Barbearia, clínica, restaurante...', '#f97316', () => setFluxo('loja'))}
                        {opcao(<User size={18} />, 'Convidar pessoa', 'Amigo, colega, profissional...', '#7c3aed', () => setFluxo('com-alguem'))}
                        {opcao(<Lock size={18} />, 'Somente eu', 'Compromisso pessoal e privado', '#10b981', () => setFluxo('pessoal'))}
                        {opcao(<CalendarDays size={18} />, 'Promover evento', 'Crie um evento público ou privado', '#f59e0b', () => setFluxo('evento-perfil'))}
                    </>
                ) : (
                    <>
                        {opcao(<User size={18} />, 'Convidar perfis', 'Envie convites para clientes ou parceiros', '#f97316', () => setFluxo('convite-loja'))}
                        {opcao(<CalendarDays size={18} />, 'Promover evento', 'Divulgue um evento da sua loja', '#f59e0b', () => setFluxo('evento-loja'))}
                    </>
                )}
            </section>
        </div>
    )
}
