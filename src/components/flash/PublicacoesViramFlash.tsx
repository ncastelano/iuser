'use client'

// Publicações agora são flashes: o painel da loja e do perfil leva a postar um flash (e a vê-los).
import Link from 'next/link'

export default function PublicacoesViramFlash({ storeId }: { storeId?: string }) {
    const postar = `/flash?novo=1${storeId ? `&loja=${storeId}` : ''}`
    return (
        <div className="rounded-2xl border border-[#e5e7eb] p-5 space-y-3">
            <p className="text-sm font-black">As publicações agora são flashes</p>
            <p className="text-sm opacity-70">
                O que você quer mostrar vai pelo Flash: ele aparece no Social, no seu perfil{storeId ? ' e na loja' : ''}, e tem curtidas e comentários no mesmo lugar.
            </p>
            <div className="flex flex-wrap gap-2">
                <Link href={postar} className="rounded-full bg-[#f97316] px-4 py-2 text-sm font-black text-white">Postar um flash</Link>
                <Link href="/flash" className="rounded-full border border-[#e5e7eb] px-4 py-2 text-sm font-black">Ver flashes</Link>
            </div>
        </div>
    )
}
