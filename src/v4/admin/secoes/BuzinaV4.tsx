'use client'
// Buzina (Administrador, v4): escrever um aviso, escolher quem recebe, ver quantas pessoas recebem e enviar.
import { useCallback, useEffect, useState } from 'react'
import { toast } from '@/lib/toast'
import { callAdminApi } from '@/lib/callAdminApi'
import { validateCampaign, type CampaignAudience } from '@/modules/campaigns/domain'
import { useCorAdmin, GRADIENTE } from '../paletaAdmin'
import { Cartao, Titulo, Botao, Campo, Entrada, Vazio, Chip } from '../ui'
import { Esqueleto } from '../../Esqueleto'
import { Send, Users } from 'lucide-react'

interface Aviso { id: string; title: string; body: string; url: string; audience: string; recipients: number; sent_count: number; created_at: string; finished_at: string | null }
interface Pessoa { id: string; name: string; profileSlug: string }
const PUBLICOS: { id: CampaignAudience; rotulo: string }[] = [{ id: 'all', rotulo: 'Todos' }, { id: 'lojistas', rotulo: 'Lojistas' }, { id: 'motoristas_sem_pix', rotulo: 'Motoristas sem Pix' }, { id: 'people', rotulo: 'Pessoas escolhidas' }]

// texto pronto do aviso aos motoristas sem Pix (dá para mudar antes de enviar)
const AVISO_SEM_PIX = { titulo: 'Cadastre o seu Pix para receber corridas', texto: 'Agora o Pix é obrigatório para dirigir no iUser. Sem ele você não aparece para os passageiros. Leva um minuto: toque aqui.', link: '/homepage/aceitar-corridas?aba=veiculo' }

export default function BuzinaV4() {
    const cor = useCorAdmin()
    const [avisos, setAvisos] = useState<Aviso[] | null>(null)
    const [publico, setPublico] = useState<CampaignAudience>('all')
    const [titulo, setTitulo] = useState('')
    const [texto, setTexto] = useState('')
    const [link, setLink] = useState('/')
    const [slugs, setSlugs] = useState('')
    const [pessoas, setPessoas] = useState<Pessoa[]>([])
    const [quantos, setQuantos] = useState<number | null>(null)
    const [ocupado, setOcupado] = useState<string | null>(null)
    const [progresso, setProgresso] = useState<{ enviados: number; faltam: number } | null>(null)

    const carregar = useCallback(async () => {
        try { const r: any = await callAdminApi('/api/admin/campaigns', { action: 'list' }); setAvisos(r.campaigns || []) }
        catch (e: any) { toast.error(e?.message || 'Não foi possível carregar') }
    }, [])
    useEffect(() => { void carregar() }, [carregar])

    const ids = () => pessoas.map((p) => p.id)
    const buscarPessoas = async () => {
        setOcupado('resolve')
        try { const r: any = await callAdminApi('/api/admin/campaigns', { action: 'resolve', slugs: slugs.split(/[\s,]+/).filter(Boolean) }); setPessoas(r.people || []); setQuantos(null) }
        catch (e: any) { toast.error(e?.message || 'Não foi possível buscar') }
        setOcupado(null)
    }
    const contar = async () => {
        setOcupado('preview')
        try { const r: any = await callAdminApi('/api/admin/campaigns', { action: 'preview', audience: publico, ids: ids() }); setQuantos(r.recipients ?? 0) }
        catch (e: any) { toast.error(e?.message || 'Não foi possível calcular') }
        setOcupado(null)
    }
    const enviar = async () => {
        const erro = validateCampaign({ title: titulo, body: texto, url: link })
        if (erro) { toast.error(erro); return }
        if (publico === 'people' && pessoas.length === 0) { toast.error('Escolha pelo menos uma pessoa.'); return }
        if (!window.confirm(`Enviar "${titulo.trim()}" para ${quantos ?? 'as'} pessoas? Não dá para desfazer.`)) return
        setOcupado('send')
        try {
            const criado: any = await callAdminApi('/api/admin/campaigns', { action: 'create', title: titulo, body: texto, url: link, audience: publico, ids: ids() })
            let enviados = 0
            let faltam = Infinity
            while (faltam > 0) {
                const passo: any = await callAdminApi('/api/admin/campaigns', { action: 'send', id: criado.id })
                enviados += passo.sent ?? 0
                faltam = passo.remaining ?? 0
                setProgresso({ enviados, faltam })
                if ((passo.sent ?? 0) === 0 && faltam > 0) break
            }
            toast.success(faltam === 0 ? `Aviso enviado para ${enviados} aparelho(s)` : `Enviado ${enviados}; faltam ${faltam}. Toque em enviar de novo para continuar.`)
            setTitulo(''); setTexto(''); setLink('/'); setQuantos(null)
            await carregar()
        } catch (e: any) { toast.error(e?.message || 'Não foi possível enviar') }
        setOcupado(null)
        setProgresso(null)
    }

    return (
        <div className="flex flex-col gap-3">
            <Cartao>
                <Titulo sub="Vai para todo aparelho com o app instalado ou com as notificações ligadas.">Buzina</Titulo>
                <div className="flex flex-wrap gap-1.5">
                    {PUBLICOS.map((p) => <Chip key={p.id} ativo={publico === p.id} onClick={() => {
                        setPublico(p.id); setQuantos(null)
                        if (p.id === 'motoristas_sem_pix' && !titulo.trim() && !texto.trim()) { setTitulo(AVISO_SEM_PIX.titulo); setTexto(AVISO_SEM_PIX.texto); setLink(AVISO_SEM_PIX.link) }
                    }}>{p.rotulo}</Chip>)}
                </div>
                {publico === 'people' && (
                    <div className="flex flex-col gap-2">
                        <div className="flex gap-2">
                            <Entrada value={slugs} onChange={(e) => setSlugs(e.target.value)} placeholder="@pessoa1, @pessoa2" />
                            <Botao variante="suave" disabled={ocupado === 'resolve'} onClick={buscarPessoas}>Buscar</Botao>
                        </div>
                        {pessoas.length > 0 && <p className="text-[11.5px]" style={{ color: cor.sub }}>Escolhidas: {pessoas.map((p) => p.name || `@${p.profileSlug}`).join(', ')}</p>}
                    </div>
                )}
                <Campo rotulo="Título"><Entrada value={titulo} onChange={(e) => setTitulo(e.target.value.slice(0, 80))} placeholder="Ex.: Promoção de fim de semana" /></Campo>
                <Campo rotulo="Texto (até 240 letras)"><textarea value={texto} onChange={(e) => setTexto(e.target.value.slice(0, 240))} rows={3} className="w-full px-3.5 py-2.5 rounded-2xl text-[13px] outline-none resize-none" style={{ background: cor.borda, color: cor.texto }} /></Campo>
                <Campo rotulo="Link dentro do iUser"><Entrada value={link} onChange={(e) => setLink(e.target.value.slice(0, 300))} placeholder="/loja-ou-publicacao" /></Campo>
                <div className="flex items-center gap-2 flex-wrap">
                    <Botao variante="suave" disabled={!!ocupado} onClick={contar}><span className="flex items-center gap-1"><Users size={13} /> {ocupado === 'preview' ? 'Contando…' : 'Ver quantas pessoas'}</span></Botao>
                    {quantos !== null && <span className="text-[13px] font-black" style={{ color: cor.texto }}>{quantos} {quantos === 1 ? 'pessoa vai receber' : 'pessoas vão receber'}</span>}
                </div>
                <button disabled={!!ocupado || quantos === null || quantos === 0} onClick={enviar} className="h-12 rounded-full text-[13px] font-black text-white disabled:opacity-50 flex items-center justify-center gap-2" style={{ background: GRADIENTE }}>
                    <Send size={15} /> {ocupado === 'send' && progresso ? `Enviando… ${progresso.enviados} · faltam ${progresso.faltam}` : ocupado === 'send' ? 'Enviando…' : 'Tocar a buzina'}
                </button>
                {quantos === null && <p className="text-[11px]" style={{ color: cor.sub }}>Veja quantas pessoas recebem antes de enviar.</p>}
            </Cartao>

            <Cartao>
                <Titulo>Últimos avisos</Titulo>
                {avisos === null ? <Esqueleto className="h-20 w-full rounded-2xl" /> : avisos.length === 0 ? <Vazio texto="Nenhum aviso enviado ainda." /> : avisos.map((a) => (
                    <div key={a.id} className="rounded-2xl px-3.5 py-2.5" style={{ background: cor.borda }}>
                        <p className="text-[13px] font-black" style={{ color: cor.texto }}>{a.title}</p>
                        <p className="text-[11px]" style={{ color: cor.sub }}>{new Date(a.created_at).toLocaleString('pt-BR')} · {a.audience} · {a.sent_count}/{a.recipients} enviados{a.finished_at ? '' : ' · em envio'}</p>
                    </div>
                ))}
            </Cartao>
        </div>
    )
}
