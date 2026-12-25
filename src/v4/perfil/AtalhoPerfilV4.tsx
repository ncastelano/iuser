'use client'
// Cartão de atalho do painel do perfil da v4: o mesmo desenho para TODOS os atalhos (ícone colorido, título, linha de apoio e seta).
// Usado no painel (/homepage/painel-perfil) e em Editar informações (/homepage/painel-perfil/configurar), para não haver dois desenhos.
import Link from 'next/link'
import { type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'

export default function AtalhoPerfilV4({ icone, t, sub, ir, cor, cinza, texto, subCor }: {
    icone: ReactNode; t: string; sub: string; ir: string; cor: string; cinza: string; texto: string; subCor: string
}) {
    return (
        <Link href={ir} className="flex items-center gap-3 rounded-2xl p-3 transition active:scale-[0.99]" style={{ background: cinza }}>
            <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: `${cor}26`, color: cor }}>{icone}</span>
            <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-black leading-tight" style={{ color: texto }}>{t}</span>
                <span className="block text-[11.5px] font-semibold mt-0.5 truncate" style={{ color: subCor }}>{sub}</span>
            </span>
            <ChevronRight size={16} style={{ color: subCor }} />
        </Link>
    )
}
