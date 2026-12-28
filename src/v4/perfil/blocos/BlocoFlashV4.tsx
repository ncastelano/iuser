'use client'
// Bloco FLASH do perfil: os flashes que a pessoa publicou. Quem vê o perfil vê os que estão no ar no Flash;
// o dono também vê o botão para postar. Quem ainda não postou e não é o dono não vê o bloco.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { useRouter } from '@/v4/useRouterV4'
import { BlocoPerfilV4, TrilhoV4, TileV4, ConviteV4 } from '../BlocoPerfilV4'

type FlashPerfil = { id: string; content: string; media_url: string | null; media_type: string | null; like_count: number; comment_count: number; created_at: string }

function urlDaMidia(m: string | null, tipo: string | null): string | null {
    if (!m || tipo === 'video') return null
    if (/^https?:\/\//.test(m)) return m
    if (m.startsWith('product-images:')) return supabase.storage.from('product-images').getPublicUrl(m.slice('product-images:'.length)).data.publicUrl || null
    return supabase.storage.from('flash-media').getPublicUrl(m).data.publicUrl || null
}

export function BlocoFlashV4({ ownerId, dono }: { ownerId: string; dono: boolean }) {
    const router = useRouter()
    const [lista, setLista] = useState<FlashPerfil[] | null>(null)

    useEffect(() => {
        let vivo = true
        void (async () => {
            const { data } = await supabase.from('flashes')
                .select('id, content, media_url, media_type, like_count, comment_count, created_at')
                .eq('author_id', ownerId).order('created_at', { ascending: false }).limit(12)
            if (vivo) setLista(((data || []) as FlashPerfil[]))
        })()
        return () => { vivo = false }
    }, [ownerId])

    const carregado = lista !== null
    const temConteudo = !!lista && lista.length > 0
    if (carregado && !temConteudo && !dono) return null

    return (
        <BlocoPerfilV4
            titulo="Flash"
            sub={temConteudo ? `${lista!.length} ${lista!.length === 1 ? 'flash' : 'flashes'} no Flash` : undefined}
            ativo={temConteudo}
            temConteudo={temConteudo}
            dono={dono}
            convite="Poste um flash para o iUser ver o que você está fazendo."
            acao={{ label: 'Postar um flash', href: '/flash?novo=1' }}
        >
            <TrilhoV4>
                {(lista || []).map((f) => (
                    <TileV4 key={f.id} largura={132}
                        imagem={urlDaMidia(f.media_url, f.media_type)}
                        nome={f.content || 'Flash'} legenda
                        detalhe={`${f.like_count} curtidas`}
                        onClick={() => router.push(`/flash?de=${f.id}`)} />
                ))}
                {dono && <ConviteV4 texto="Poste o próximo flash." acao={{ label: 'Postar um flash', href: '/flash?novo=1' }} />}
            </TrilhoV4>
        </BlocoPerfilV4>
    )
}
