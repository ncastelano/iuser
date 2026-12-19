// /homepage/painel-loja/<loja>/configurar — as configurações da loja ficam DENTRO do painel (regra: tudo se edita no painel).
// Seções já reescritas na v4 aparecem aqui no desenho v4 (hoje: "dados" = descrição e links). As demais usam o miolo da v3,
// dentro da moldura v4, até cada uma ser reescrita.
'use client'

import AgendaHorarioV4 from '@/v4/screens/AgendaHorarioV4'
import { useParams, useSearchParams } from 'next/navigation'
import FrameV4 from '@/v4/screens/FrameV4'
import IdentidadeLojaV4 from '@/v4/screens/IdentidadeLojaV4'
import PublicacoesLojaV4 from '@/v4/screens/PublicacoesLojaV4'
import ServicosLojaV4 from '@/v4/screens/ServicosLojaV4'
import AgendaLojaV4 from '@/v4/screens/AgendaLojaV4'
import PlanoLojaV4 from '@/v4/screens/PlanoLojaV4'
import NotificacoesLojaV4 from '@/v4/screens/NotificacoesLojaV4'
import { useTheme } from '@/app/contexts/theme'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { Esqueleto } from '@/v4/Esqueleto'
import PainelLojaV4 from '@/v4/screens/PainelLojaV4'

export default function V4ConfigurarLoja() {
    const params = useParams()
    const sp = useSearchParams()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' } : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const slug = decodeURIComponent((Array.isArray(params.storeSlug) ? params.storeSlug[0] : params.storeSlug) || '')
    if (sp.get('secao') === 'dados') return <FrameV4><IdentidadeLojaV4 storeSlug={slug} /></FrameV4>
    if (sp.get('secao') === 'notificacoes') return <FrameV4><StoreNotifVirtual slug={slug} cor={cor} /></FrameV4>
    if (sp.get('secao') === 'plano') return <FrameV4><div className="mt-2"><PlanoLojaV4 cor={cor} /></div></FrameV4>
    if (sp.get('secao') === 'agenda') return <FrameV4><AgendaLojaV4 storeSlug={slug} cor={cor} /></FrameV4>
    if (sp.get('secao') === 'horarios') return <FrameV4><StoreHorariosV4 slug={slug} /></FrameV4>
    if (sp.get('secao') === 'servicos') return <FrameV4><ServicosLojaV4 storeSlug={slug} cor={cor} /></FrameV4>
    if (sp.get('secao') === 'publicacoes') return <FrameV4><div className="mt-2"><PublicacoesLojaV4 alvo={{ tipo: 'loja', storeSlug: slug }} cor={cor} /></div></FrameV4>
    return <FrameV4><PainelLojaV4 /></FrameV4>
}

// o id da loja vem do slug (a view do dono), para a tela de avisos
function StoreNotifVirtual({ slug, cor }: { slug: string; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const [id, setId] = useState<string | null | undefined>(undefined)
    useEffect(() => {
        let vivo = true
        supabase.from('my_stores').select('id').eq('storeSlug', slug).maybeSingle().then(({ data }) => { if (vivo) setId((data as { id: string } | null)?.id ?? null) })
        return () => { vivo = false }
    }, [slug])
    if (id === undefined) return <Esqueleto className="h-[200px] w-full rounded-3xl" />
    if (id === null) return <div className="rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Você não tem acesso a esta loja.</p></div>
    return <NotificacoesLojaV4 storeId={id} cor={cor} />
}

// horário de funcionamento da loja (stores.opening_hours), achado pelo slug (a view do dono)
function StoreHorariosV4({ slug }: { slug: string }) {
    const [id, setId] = useState<string | null | undefined>(undefined)
    useEffect(() => {
        let vivo = true
        supabase.from('my_stores').select('id').eq('storeSlug', slug).maybeSingle().then(({ data }) => { if (vivo) setId((data as { id: string } | null)?.id ?? null) })
        return () => { vivo = false }
    }, [slug])
    if (id === undefined) return null
    if (!id) return null
    return <AgendaHorarioV4 alvo={{ tipo: 'loja', storeId: id, storeSlug: slug }} />
}
