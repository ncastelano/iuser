'use client'
// Pausar a loja na v4 (fim da seção Dados da loja): `stores.is_active`, como a v3. Pausada, a loja some das listas e não recebe
// pedidos; nada é apagado e religar devolve tudo. Pausar pede confirmação de um segundo toque.
import { useState } from 'react'
import { EyeOff } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'

export default function PausarLojaV4({ storeId, ativaInicial, cor }: { storeId: string; ativaInicial: boolean; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const [ativa, setAtiva] = useState(ativaInicial)
    const [confirmando, setConfirmando] = useState(false)
    const [ocupado, setOcupado] = useState(false)

    const mudar = async (ativar: boolean) => {
        setOcupado(true)
        const { error } = await supabase.from('stores').update({ is_active: ativar }).eq('id', storeId)
        setOcupado(false)
        setConfirmando(false)
        if (error) { toast.error('Não deu para mudar agora', { description: error.message }); return }
        setAtiva(ativar)
        toast.success(ativar ? 'Loja voltou ao ar' : 'Loja pausada', { description: ativar ? 'Ela aparece de novo para os clientes.' : 'Ela some das listas e não recebe pedidos. Nada foi apagado.' })
    }

    return (
        <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
            <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: '#64748b22', color: '#64748b' }}><EyeOff size={18} /></span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[14px] font-black">Pausar a loja</span>
                    <span className="block text-[12px] font-semibold" style={{ color: cor.sub }}>{ativa ? 'A loja está no ar.' : 'A loja está pausada: não aparece nas listas e não recebe pedidos.'}</span>
                </span>
                {!confirmando && (
                    <button type="button" role="switch" aria-checked={!ativa} aria-label={ativa ? 'Pausar a loja' : 'Religar a loja'} disabled={ocupado}
                        onClick={() => (ativa ? setConfirmando(true) : mudar(true))}
                        className="h-7 w-12 rounded-full relative flex-shrink-0 disabled:opacity-50" style={{ background: !ativa ? '#64748b' : cor.borda }}>
                        <span className="absolute top-0.5 w-6 h-6 rounded-full bg-white transition-all" style={{ left: !ativa ? 22 : 2 }} />
                    </button>
                )}
            </div>
            {confirmando && (
                <div className="rounded-2xl p-3 flex flex-col gap-2" style={{ background: cor.borda }}>
                    <p className="text-[12.5px] font-semibold">Pausar tira a loja das listas e para os pedidos. Nada é apagado, e você religa quando quiser. Confirma?</p>
                    <div className="grid grid-cols-2 gap-2">
                        <button type="button" onClick={() => setConfirmando(false)} className="h-10 rounded-full text-[13px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Cancelar</button>
                        <button type="button" onClick={() => mudar(false)} disabled={ocupado} className="h-10 rounded-full text-[13px] font-black text-white disabled:opacity-50" style={{ background: '#64748b' }}>{ocupado ? 'Pausando…' : 'Pausar a loja'}</button>
                    </div>
                </div>
            )}
        </section>
    )
}
