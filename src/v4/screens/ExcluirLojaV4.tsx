'use client'
// Excluir a loja na v4 (dentro de Editar loja → Dados). Irreversível: pede a senha da conta e a rota /api/stores/delete confere
// o dono, a senha e os pedidos em andamento (a mesma regra da v3). Ao excluir, leva para o início.
import { useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { Trash2 } from 'lucide-react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'

export default function ExcluirLojaV4({ storeId, storeName, cor }: { storeId: string; storeName: string; cor: { texto: string; sub: string; cinza: string; borda: string } }) {
    const router = useRouter()
    const [aberto, setAberto] = useState(false)
    const [senha, setSenha] = useState('')
    const [ocupado, setOcupado] = useState(false)

    const excluir = async () => {
        if (!senha) { toast.error('Digite sua senha para confirmar'); return }
        setOcupado(true)
        try {
            await callAdminApi('/api/stores/delete', { storeId, password: senha })
            toast.success('Loja excluída')
            router.push('/homepage')
        } catch (e: any) {
            toast.error('Não deu para excluir a loja', { description: e?.message || 'Tente de novo' })
        } finally {
            setOcupado(false)
        }
    }

    return (
        <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza, border: '1px solid #dc262633' }}>
            <div className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: '#dc262622', color: '#dc2626' }}><Trash2 size={18} /></span>
                <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-black">Excluir a loja</span>
                    <span className="block text-[11.5px] font-semibold" style={{ color: cor.sub }}>Apaga a loja, produtos, pedidos, publicações e tudo ligado a ela. Não dá para desfazer.</span>
                </span>
            </div>
            {!aberto ? (
                <button type="button" onClick={() => setAberto(true)} className="h-10 rounded-xl text-[12.5px] font-black" style={{ background: '#dc262622', color: '#dc2626' }}>Excluir {storeName}</button>
            ) : (
                <div className="flex flex-col gap-2">
                    <label className="flex flex-col gap-1 text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>
                        Sua senha para confirmar
                        <input type="password" value={senha} onChange={(e) => setSenha(e.target.value)} autoComplete="current-password" className="h-10 rounded-xl px-3 text-[13.5px] font-semibold normal-case tracking-normal outline-none" style={{ background: cor.borda, color: cor.texto }} />
                    </label>
                    <div className="flex gap-2">
                        <button type="button" onClick={() => { setAberto(false); setSenha('') }} className="h-10 flex-1 rounded-xl text-[12.5px] font-black" style={{ background: cor.borda, color: cor.texto }}>Cancelar</button>
                        <button type="button" onClick={excluir} disabled={ocupado || !senha} className="h-10 flex-1 rounded-xl text-[12.5px] font-black text-white disabled:opacity-40" style={{ background: '#dc2626' }}>{ocupado ? 'Excluindo…' : 'Excluir loja'}</button>
                    </div>
                </div>
            )}
        </section>
    )
}
