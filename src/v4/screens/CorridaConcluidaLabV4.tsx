'use client'
// Prévia (só para conferir) do cartão "Corrida concluída": uma aba para cada forma de pagamento.
// Pix usa uma corrida real já concluída (a chave do motorista sai do banco); dinheiro e cartão são exemplos.
import { useState } from 'react'
import FrameV4 from '@/v4/screens/FrameV4'
import CorridaConcluidaV4 from '@/v4/CorridaConcluidaV4'
import type { CorridaConcluida } from '@/v4/pedidosVivosV4'

const ABAS: { id: string; titulo: string; corrida: CorridaConcluida }[] = [
    { id: 'pix', titulo: 'Pix', corrida: { id: '3209f172-1281-4875-8112-c544140e19a7', preco: 8.04, pagamento: 'pix', driverId: null, driverNome: 'Fábio Barbosa', avaliada: false } },
    { id: 'dinheiro', titulo: 'Dinheiro', corrida: { id: 'exemplo-dinheiro', preco: 12.5, pagamento: 'dinheiro', driverId: null, driverNome: 'Dani Entregadora', avaliada: false } },
    { id: 'cartao', titulo: 'Cartão', corrida: { id: 'exemplo-cartao', preco: 15.9, pagamento: 'cartao', driverId: null, driverNome: 'Léo Motorista', avaliada: false } },
]

export default function CorridaConcluidaLabV4() {
    const [aba, setAba] = useState('pix')
    const atual = ABAS.find((a) => a.id === aba) ?? ABAS[0]
    return (
        <FrameV4>
            <div className="max-w-[520px] mx-auto px-4 pt-4 pb-28">
                <h1 className="text-[18px] font-black">Corrida concluída · prévia</h1>
                <p className="text-[12px] font-semibold opacity-70 mt-0.5">Como fica no fim da corrida para cada forma de pagamento.</p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                    {ABAS.map((a) => (
                        <button key={a.id} type="button" onClick={() => setAba(a.id)}
                            className="h-10 rounded-xl text-[13px] font-black transition"
                            style={{ background: aba === a.id ? '#f97316' : 'rgba(127,127,127,0.15)', color: aba === a.id ? '#ffffff' : 'inherit' }}>
                            {a.titulo}
                        </button>
                    ))}
                </div>
                <div className="mt-4 rounded-3xl overflow-hidden" style={{ boxShadow: '0 10px 28px rgba(0,0,0,0.18)' }}>
                    <CorridaConcluidaV4 key={atual.id} corrida={atual.corrida} laboratorio />
                </div>
            </div>
        </FrameV4>
    )
}
