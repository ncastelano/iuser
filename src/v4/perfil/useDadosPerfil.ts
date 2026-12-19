'use client'
// Dados da página de perfil da v4: uma busca só para o cabeçalho e para todos os blocos.
// Quem é o dono sai do usuário logado (useProfile); o visitante só vê o que é público (colunas públicas e itens ativos).
// Lê: profiles (PROFILE_PUBLIC_SELECT), stores (STORE_PUBLIC_SELECT), driver_vehicles e products (listing_type service_offer | desapego | publication).
// Não grava nada.
import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase/client'
import { PROFILE_PUBLIC_SELECT, STORE_PUBLIC_SELECT } from '@/lib/publicColumns'
import { useProfile } from '@/app/contexts/ProfileContext'

/** Um item que a pessoa publica no perfil (serviço, produto para vender ou publicação). */
export interface ItemPerfil {
    id: string
    name: string
    slug: string
    price: number | null
    imagem: string | null
    usado: boolean
    criadoEm: string
}

export interface LojaPerfil { id: string; name: string; storeSlug: string; logo: string | null; category: string | null; ativa: boolean }

export interface VeiculoPerfil { tipo: string | null; marca: string | null; modelo: string | null; cor: string | null; foto: string | null }

export interface DadosPerfil {
    carregando: boolean
    naoEncontrado: boolean
    perfil: any | null
    /** true quando quem olha é o próprio dono (e ele não escolheu "ver como cliente") */
    dono: boolean
    /** o dono olhando a própria página como cliente */
    verComoCliente: boolean
    setVerComoCliente: (v: boolean) => void
    lojas: LojaPerfil[]
    veiculo: VeiculoPerfil | null
    servicos: ItemPerfil[]
    aVenda: ItemPerfil[]
    publicacoes: ItemPerfil[]
    recarregar: () => void
}

const imgProduto = (p: string | null) => (p ? supabase.storage.from('product-images').getPublicUrl(p).data.publicUrl : null)
const imgLoja = (p: string | null) => (p ? supabase.storage.from('store-logos').getPublicUrl(p).data.publicUrl : null)
const imgCarro = (p: string | null) => (p ? (p.startsWith('http') ? p : supabase.storage.from('driver-car-photos').getPublicUrl(p).data.publicUrl) : null)

function paraItem(r: any): ItemPerfil {
    return { id: r.id, name: r.name, slug: r.slug, price: r.price == null ? null : Number(r.price), imagem: imgProduto(r.image_url), usado: !!r.is_used, criadoEm: r.created_at }
}

const COLUNAS_ITEM = 'id, name, slug, price, image_url, is_used, created_at'

export function useDadosPerfil(slug: string): DadosPerfil {
    const { userId } = useProfile()
    const [carregando, setCarregando] = useState(true)
    const [naoEncontrado, setNaoEncontrado] = useState(false)
    const [perfil, setPerfil] = useState<any | null>(null)
    const [lojas, setLojas] = useState<LojaPerfil[]>([])
    const [veiculo, setVeiculo] = useState<VeiculoPerfil | null>(null)
    const [servicos, setServicos] = useState<ItemPerfil[]>([])
    const [aVenda, setAVenda] = useState<ItemPerfil[]>([])
    const [publicacoes, setPublicacoes] = useState<ItemPerfil[]>([])
    const [verComoCliente, setVerComoCliente] = useState(false)
    const [versao, setVersao] = useState(0)

    const recarregar = useCallback(() => setVersao((v) => v + 1), [])

    useEffect(() => {
        let vivo = true
        ;(async () => {
            setCarregando(true)
            const { data: p } = await supabase.from('profiles').select(PROFILE_PUBLIC_SELECT).eq('profileSlug', slug).maybeSingle()
            if (!vivo) return
            if (!p) { setNaoEncontrado(true); setCarregando(false); return }
            const pr: any = p
            const souDono = !!userId && userId === pr.id

            const [{ data: lj }, { data: veh }, { data: svc }, { data: ven }, { data: pub }] = await Promise.all([
                supabase.from('stores').select(STORE_PUBLIC_SELECT).eq('owner_id', pr.id),
                supabase.from('driver_vehicles').select('vehicle_kind, car_brand, car_model, car_color, car_photo_url').eq('driver_id', pr.id).order('updated_at', { ascending: false }).limit(1).maybeSingle(),
                supabase.from('products').select(COLUNAS_ITEM).eq('owner_id', pr.id).is('store_id', null).eq('listing_type', 'service_offer').eq('is_active', true).order('created_at', { ascending: false }),
                supabase.from('products').select(COLUNAS_ITEM).eq('owner_id', pr.id).is('store_id', null).eq('listing_type', 'desapego').eq('is_active', true).order('created_at', { ascending: false }),
                supabase.from('products').select(COLUNAS_ITEM).eq('owner_id', pr.id).is('store_id', null).eq('listing_type', 'publication').eq('is_active', true).order('created_at', { ascending: false }),
            ])
            if (!vivo) return

            const todasLojas = ((lj as any[]) || []).map((l) => ({ id: l.id, name: l.name, storeSlug: l.storeSlug, logo: imgLoja(l.logo_url), category: l.category || null, ativa: !!l.is_active }))
            const v: any = veh
            setPerfil(pr)
            setLojas(souDono ? todasLojas : todasLojas.filter((l) => l.ativa))
            setVeiculo(v ? { tipo: v.vehicle_kind || null, marca: v.car_brand || null, modelo: v.car_model || null, cor: v.car_color || null, foto: imgCarro(v.car_photo_url) } : null)
            setServicos(((svc as any[]) || []).map(paraItem))
            setAVenda(((ven as any[]) || []).map(paraItem))
            setPublicacoes(((pub as any[]) || []).map(paraItem))
            setCarregando(false)
        })()
        return () => { vivo = false }
    }, [slug, userId, versao])

    const dono = !!perfil && !!userId && userId === perfil.id && !verComoCliente

    return { carregando, naoEncontrado, perfil, dono, verComoCliente, setVerComoCliente, lojas, veiculo, servicos, aVenda, publicacoes, recarregar }
}
