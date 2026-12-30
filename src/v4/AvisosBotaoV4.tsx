'use client'
// Ícone de avisos da v4, ao lado do botão do carrinho. Sempre aparece; o selo com a quantidade só quando há aviso não lido. Leva direto à página de avisos.
import { Bell } from 'lucide-react'
import { useRouter } from '@/v4/useRouterV4'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useAvisosV4 } from './avisosV4'
import { iniciarProgresso } from './progressoV4'

export default function AvisosBotaoV4({ cor, fundo, borda, tamanho = 48 }: { cor: string; fundo: string; borda: string; tamanho?: number }) {
    const router = useRouter()
    const { userId } = useProfile()
    const { naoLidosLista } = useAvisosV4(userId)
    const naoLidos = naoLidosLista.length
    return (
        <button
            type="button"
            onClick={() => { iniciarProgresso(); router.push('/homepage/avisos') }}
            aria-label={naoLidos === 0 ? 'Avisos' : `${naoLidos} ${naoLidos === 1 ? 'aviso não lido' : 'avisos não lidos'}`}
            className="relative flex-shrink-0 flex items-center justify-center rounded-full transition active:scale-95"
            style={{ width: tamanho, height: tamanho, background: fundo, border: `1px solid ${borda}`, color: cor }}
        >
            <Bell size={20} strokeWidth={2} />
            {naoLidos > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 rounded-full text-[11px] font-black flex items-center justify-center text-white" style={{ background: '#f97316' }}>
                    {naoLidos > 9 ? '9+' : naoLidos}
                </span>
            )}
        </button>
    )
}
