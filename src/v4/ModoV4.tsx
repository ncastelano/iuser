'use client'
// Menu "Com qual modo você quer usar o iUser?" da v4 (abre pelo botão Modo da barra da v4).
// Cópia do menu de modos da v3 com o desenho da v4: pessoa, cada loja e cada veículo, cada um num cartão escuro.
import { useEffect, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Car, Store, User, X } from 'lucide-react'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { supabase } from '@/lib/supabase/client'
import { lockBodyScroll } from '@/lib/bodyScrollLock'
import CarrinhoBotaoV4 from './CarrinhoBotaoV4'
import AvisosBotaoV4 from './AvisosBotaoV4'

// Cores do menu conforme o tema da v4 (claro ou escuro): nada fixo no escuro
import { DEGRADE_LARANJA_VERMELHO } from '@/v4/degradeV4'
type Paleta = { fundo: string; texto: string; sub: string; cartao: string; borda: string; tracejado: string; fechar: string; overlay: string }
const PALETA_CLARO: Paleta = { fundo: '#ffffff', texto: '#0b0d10', sub: '#71717a', cartao: '#f4f5f7', borda: '#e4e4e7', tracejado: '#d4d4d8', fechar: '#f4f5f7', overlay: 'rgba(11,13,16,0.35)' }
const PALETA_ESCURO: Paleta = { fundo: '#0b0d10', texto: '#f4f6f0', sub: '#a1a1aa', cartao: '#161a20', borda: '#2a2f38', tracejado: '#2a2f38', fechar: '#161a20', overlay: 'rgba(0,0,0,0.6)' }

type Loja = { id: string; name: string; slug: string; logo: string | null }
type Veiculo = { slug: string; kind: string | null; model: string | null; photo: string | null }

const ROTULO_VEICULO: Record<string, string> = { carro: 'Carro', moto: 'Moto', bicicleta: 'Bicicleta' }

/** O banco guarda a foto como caminho dentro do bucket (ou já como endereço completo). Devolve o endereço para mostrar. */
function arquivoPublico(bucket: string, valor: string | null | undefined): string | null {
    if (!valor) return null
    if (/^https?:\/\//.test(valor)) return valor
    return supabase.storage.from(bucket).getPublicUrl(valor).data.publicUrl || null
}

export const MODO_DESTINO_KEY = 'iuser_v4_modo_destino'

export default function ModoV4({ aberto, onFechar }: { aberto: boolean; onFechar: () => void }) {
    const router = useRouter()
    const { userId, profileSlug, profileName, avatarUrl, loading: carregandoPerfil } = useProfile()
    // sem conta: o menu mostra o que o visitante pode fazer (igual à v3), não os modos
    const visitante = !userId
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const P = claro ? PALETA_CLARO : PALETA_ESCURO
    const [lojas, setLojas] = useState<Loja[]>([])
    const [veiculos, setVeiculos] = useState<Veiculo[]>([])
    const [carregou, setCarregou] = useState(false)

    // os modos (lojas e veículos) só são buscados quando o menu abre
    useEffect(() => {
        if (!aberto) return
        if (!userId) { setLojas([]); setVeiculos([]); setCarregou(true); return }
        let vivo = true
        Promise.all([
            supabase.from('stores').select('id, name, "storeSlug", logo_url, store_address').eq('owner_id', userId),
            supabase.from('driver_vehicles').select('vehicle_kind, vehicle_slug, car_model, car_photo_url').eq('driver_id', userId),
        ]).then(([{ data: sts }, { data: veh }]) => {
            if (!vivo) return
            setLojas((sts || []).map((s: any) => ({ id: s.id, name: s.name, slug: s.storeSlug, logo: arquivoPublico('store-logos', s.logo_url) })))
            setVeiculos((veh || []).map((v: any) => ({ slug: v.vehicle_slug, kind: v.vehicle_kind, model: v.car_model, photo: arquivoPublico('driver-car-photos', v.car_photo_url) })))
            setCarregou(true)
        })
        return () => { vivo = false }
    }, [aberto, userId])

    // trava a rolagem da página enquanto o menu está aberto
    useEffect(() => {
        if (!aberto) return
        return lockBodyScroll()
    }, [aberto])

    if (!aberto) return null
    // enquanto o perfil não chegou, não mostra nem o menu de visitante nem o de modos (evita piscar)
    if (carregandoPerfil) return null

    // o destino leva o tipo de modo (pessoa, loja, motorista): a tela de chegada faz a animação de deslocamento entre eles
    const ir = (href: string, modo: 'pessoa' | 'loja' | 'motorista') => {
        try { sessionStorage.setItem(MODO_DESTINO_KEY, JSON.stringify({ para: modo, de: window.location.pathname })) } catch { /* sem sessionStorage: segue sem animação */ }
        onFechar(); router.push(href)
    }

    // visitante: fecha o menu e vai à tela (sem a animação de modo, que é só entre modos da conta)
    const irVisitante = (href: string) => { onFechar(); router.push(href) }

    return (
        <div className="fixed inset-0 z-[80] flex flex-col justify-end" onClick={onFechar}>
            <div className="absolute inset-0" style={{ background: P.overlay }} />
            <div
                onClick={(e) => e.stopPropagation()}
                className="relative w-full max-w-[720px] mx-auto rounded-t-3xl px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+96px)] max-h-[82dvh] overflow-y-auto"
                style={{ background: P.fundo, color: P.texto, borderTop: `1px solid ${P.borda}` }}
            >
                <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                        <div className="text-[17px] font-black leading-tight">{visitante ? 'Você está como visitante' : 'Com qual modo você quer usar o iUser?'}</div>
                        {!visitante && profileSlug && <div className="text-[12px] mt-0.5" style={{ color: P.sub }}>@{profileSlug}</div>}
                    </div>
                    <button onClick={onFechar} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: P.fechar }}>
                        <X size={18} color={P.texto} />
                    </button>
                </div>

                {visitante ? (
                    <div className="flex flex-col gap-2">
                        {/* o visitante e o criar conta são UM cartão, igual à v3: deixa claro que está sem conta e o próximo passo */}
                        <div className="w-full rounded-2xl p-3" style={{ background: P.cartao, border: `2px solid #fde68a` }}>
                            <button onClick={() => irVisitante('/cadastrar')} className="w-full flex items-center gap-3 text-left">
                                <span className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: '#2563eb' }}>
                                    <User size={20} color="#ffffff" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block text-[15px] font-bold" style={{ color: P.texto }}>Visitante</span>
                                    <span className="block text-[12px]" style={{ color: P.sub }}>Sem conta · crie a sua grátis, leva um minuto</span>
                                </span>
                            </button>
                            <div className="flex gap-2 mt-3">
                                <button onClick={() => irVisitante('/cadastrar')} className="flex-1 h-10 rounded-full text-[13px] font-black text-white" style={{ background: DEGRADE_LARANJA_VERMELHO }}>Criar conta</button>
                                <button onClick={() => irVisitante('/login')} className="flex-1 h-10 rounded-full text-[13px] font-black" style={{ border: `1px solid ${P.borda}`, color: P.texto }}>Fazer login</button>
                            </div>
                        </div>
                        {/* deixa claro que dá para ter loja e ser motorista: cria a conta e já cai no próximo passo */}
                        <Cartao titulo="Criar minha loja" subtitulo="Crie a conta e cadastre sua loja grátis" imagem={null} icone={<Store size={20} color="#ffffff" />} cor="#f97316" P={P}
                            onClick={() => irVisitante(`/cadastrar?redirect=${encodeURIComponent('/criar-loja')}`)} />
                        <Cartao titulo="Ser motorista" subtitulo="Crie a conta e cadastre seu veículo" imagem={null} icone={<Car size={20} color="#ffffff" />} cor="#16a34a" P={P}
                            onClick={() => irVisitante(`/cadastrar?redirect=${encodeURIComponent('/canal-do-motorista?aba=painel')}`)} />
                    </div>
                ) : (
                <div className="flex flex-col gap-3">
                    <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                            <Cartao
                                titulo={profileName || 'Pessoa'}
                                subtitulo="Comprar, contratar, publicar"
                                imagem={avatarUrl}
                                icone={<User size={20} color="#ffffff" />}
                                cor="#2563eb"
                                P={P}
                                onClick={() => ir('/homepage/painel-perfil', 'pessoa')}
                            />
                        </div>
                        {/* carrinho: o mesmo destino do item Itens da barra */}
                        <div className="flex items-center gap-2">
                        <CarrinhoBotaoV4 cor={P.texto} fundo={P.cartao} borda={P.borda} tamanho={64} />
                        <AvisosBotaoV4 cor={P.texto} fundo={P.cartao} borda={P.borda} tamanho={64} />
                        </div>
                    </div>

                    {lojas.map((l) => (
                        <div key={l.id} className="flex flex-col gap-1.5">
                            <Cartao
                                titulo={l.name}
                                subtitulo="Modo loja"
                                imagem={l.logo}
                                icone={<Store size={20} color="#ffffff" />}
                                cor="#f97316"
                                P={P}
                                onClick={() => ir(`/homepage/painel-loja/${encodeURIComponent(l.slug)}`, 'loja')}
                            />
                        </div>
                    ))}

                    {veiculos.map((v) => (
                        <Cartao
                            key={v.slug}
                            titulo={`${ROTULO_VEICULO[v.kind ?? ''] || 'Veículo'}${v.model ? ` · ${v.model}` : ''}`}
                            subtitulo="Modo motorista"
                            imagem={v.photo}
                            icone={<Car size={20} color="#ffffff" />}
                            cor="#16a34a"
                            P={P}
                            onClick={() => ir('/homepage/canal-do-motorista?aba=painel', 'motorista')}
                        />
                    ))}

                    {carregou && lojas.length === 0 && veiculos.length === 0 && (
                        <div className="rounded-2xl border border-dashed px-4 py-4 text-[12px]" style={{ borderColor: P.tracejado, color: P.sub }}>
                            Você ainda não tem loja nem veículo. Crie a sua loja ou cadastre um veículo para usar outros modos.
                        </div>
                    )}
                </div>
                )}
            </div>
        </div>
    )
}

function Cartao({ titulo, subtitulo, imagem, icone, cor, P, onClick }: {
    titulo: string
    subtitulo: string
    imagem: string | null | undefined
    icone: React.ReactNode
    cor: string
    P: Paleta
    onClick: () => void
}) {
    return (
        <button onClick={onClick} className="w-full flex items-center gap-3 rounded-2xl p-3 text-left transition active:scale-[0.98]" style={{ background: P.cartao, border: `1px solid ${P.borda}` }}>
            <span className="w-12 h-12 rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center" style={{ background: cor }}>
                {imagem
                    ? <img src={imagem} alt="" className="w-full h-full object-cover" loading="lazy" />
                    : icone}
            </span>
            <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold truncate" style={{ color: P.texto }}>{titulo}</span>
                <span className="block text-[12px] truncate" style={{ color: P.sub }}>{subtitulo}</span>
            </span>
        </button>
    )
}
