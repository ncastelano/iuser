'use client'
// Configurações do perfil da v4: plano de fundo (sem imagem ou sua imagem), conversas pelo iUser (liga/desliga)
// e WhatsApp (número para avisos). Cada mudança vale na hora e fica salva na conta.
import { useEffect, useState } from 'react'
import { Camera, Check, Palette } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useTheme } from '@/app/contexts/theme'
import { useProfile } from '@/app/contexts/ProfileContext'
import { Esqueleto } from '../Esqueleto'

const GRADIENTE = 'linear-gradient(135deg, #f97316, #dc2626)'

interface Perfil { id: string; chat_enabled: boolean | null; whatsapp: string | null; background_mode: string | null; background_image_url: string | null }

export default function ConfigPerfilV4() {
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, bgMode, customBgUrl, setBgMode, setCustomBgUrl } = useProfile()
    const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined)
    const [whatsapp, setWhatsapp] = useState('')
    const [usaWhatsapp, setUsaWhatsapp] = useState(false)
    const [salvando, setSalvando] = useState(false)
    const [enviandoFundo, setEnviandoFundo] = useState(false)

    useEffect(() => {
        if (!userId) return
        void supabase.from('my_profile').select('id, chat_enabled, whatsapp, background_mode, background_image_url').eq('id', userId).maybeSingle().then(({ data }) => {
            const p = (data as Perfil) || null
            setPerfil(p)
            if (p?.whatsapp) { setWhatsapp(p.whatsapp); setUsaWhatsapp(true) }
        })
    }, [userId])

    if (perfil === undefined) return <Esqueleto className="h-40 w-full rounded-3xl" />
    if (!perfil || !userId) return <p className="text-sm text-center py-8" style={{ color: cor.sub }}>Entre na sua conta para mudar as configurações.</p>

    const chatLigado = !!perfil.chat_enabled

    const alternarChat = async () => {
        const proximo = !chatLigado
        const { error } = await supabase.from('profiles').update({ chat_enabled: proximo }).eq('id', userId)
        if (error) { toast.error('Erro ao salvar: ' + error.message); return }
        setPerfil({ ...perfil, chat_enabled: proximo })
        toast.success(proximo ? 'Chat ligado: seu perfil agora mostra o botão Conversar' : 'Chat desligado')
    }

    const salvarWhatsapp = async () => {
        const limpo = usaWhatsapp ? whatsapp.replace(/[^\d+]/g, '').trim() : ''
        if (usaWhatsapp && limpo.replace(/\D/g, '').length < 10) { toast.error('Digite um número com DDD (mínimo 10 dígitos)'); return }
        setSalvando(true)
        const { error } = await supabase.from('profiles').update({ whatsapp: limpo || null }).eq('id', userId)
        setSalvando(false)
        if (error) { toast.error('Erro ao salvar: ' + error.message); return }
        setPerfil({ ...perfil, whatsapp: limpo || null })
        toast.success('WhatsApp salvo')
    }

    const escolherFundo = async (modo: 'black' | 'custom') => {
        setBgMode(modo)
        const { error } = await supabase.from('profiles').update({ background_mode: modo, background_image_url: modo === 'custom' ? customBgUrl : null }).eq('id', userId)
        if (error) toast.error('Erro ao salvar: ' + error.message)
    }

    const enviarFundo = async (arquivo: File) => {
        if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(arquivo.type)) { toast.error('Escolha uma imagem (JPG, PNG, WebP, GIF ou AVIF)'); return }
        setEnviandoFundo(true)
        try {
            const ext = arquivo.name.split('.').pop() || 'jpg'
            const nome = `${userId}/bg-${Date.now()}.${ext}`
            const { error } = await supabase.storage.from('backgrounds').upload(nome, arquivo, { upsert: false })
            if (error) throw error
            const url = supabase.storage.from('backgrounds').getPublicUrl(nome).data.publicUrl
            setCustomBgUrl(url)
            setBgMode('custom')
            const { error: e2 } = await supabase.from('profiles').update({ background_mode: 'custom', background_image_url: url }).eq('id', userId)
            if (e2) throw e2
            toast.success('Imagem de fundo salva')
        } catch (e: any) {
            toast.error('Não foi possível enviar a imagem: ' + (e?.message || 'erro'))
        } finally { setEnviandoFundo(false) }
    }

    return (
        <div className="flex flex-col gap-3">
            {/* plano de fundo */}
            <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <div>
                    <p className="text-[15px] font-black" style={{ color: cor.texto }}>Plano de fundo</p>
                    <p className="text-[12px]" style={{ color: cor.sub }}>Escolha o visual do app</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    {([{ m: 'black' as const, t: 'Sem imagem', I: Palette }, { m: 'custom' as const, t: 'Sua imagem', I: Camera }]).map(({ m, t, I }) => {
                        const ativo = (bgMode || 'black') === m
                        return (
                            <button key={m} onClick={() => escolherFundo(m)} aria-pressed={ativo} className="relative flex items-center gap-2 px-4 py-2 rounded-full text-[12px] font-bold"
                                style={{ background: ativo ? GRADIENTE : 'transparent', border: `1px solid ${ativo ? 'transparent' : cor.borda}`, color: ativo ? '#ffffff' : cor.sub }}>
                                {ativo && <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full flex items-center justify-center" style={{ background: '#10b981' }}><Check size={8} color="#ffffff" /></span>}
                                <I size={14} /> {t}
                            </button>
                        )
                    })}
                </div>
                {(bgMode || 'black') === 'custom' && (
                    <div className="flex items-center gap-3 rounded-2xl p-3" style={{ background: cor.borda }}>
                        <span className="w-14 h-14 rounded-xl overflow-hidden flex items-center justify-center flex-shrink-0" style={{ background: GRADIENTE }}>
                            {customBgUrl ? <img src={customBgUrl} alt="" className="w-full h-full object-cover" /> : <Camera size={18} color="#fff" />}
                        </span>
                        <div className="min-w-0 flex-1">
                            <p className="text-[13px] font-black" style={{ color: cor.texto }}>{customBgUrl ? 'Imagem personalizada' : 'Nenhuma imagem selecionada'}</p>
                            <p className="text-[11px]" style={{ color: cor.sub }}>JPG, PNG, WebP, GIF ou AVIF</p>
                        </div>
                        <label className="px-4 py-2 rounded-full text-[12px] font-black text-white cursor-pointer" style={{ background: GRADIENTE }}>
                            {enviandoFundo ? 'Enviando…' : customBgUrl ? 'Trocar' : 'Escolher'}
                            <input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden" disabled={enviandoFundo}
                                onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void enviarFundo(f) }} />
                        </label>
                    </div>
                )}
            </section>

            {/* conversas */}
            <section className="rounded-3xl p-4 flex items-center justify-between gap-3" style={{ background: cor.cinza }}>
                <div className="min-w-0">
                    <p className="text-[14px] font-black" style={{ color: cor.texto }}>Receber conversas pelo iUser</p>
                    <p className="text-[12px] mt-0.5" style={{ color: cor.sub }}>{chatLigado ? 'Seu perfil mostra o botão Conversar.' : 'Ligue para as pessoas poderem te chamar por mensagem pelo seu perfil.'}</p>
                </div>
                <button onClick={alternarChat} role="switch" aria-checked={chatLigado} aria-label="Receber conversas pelo iUser"
                    className="relative w-12 h-6 rounded-full flex-shrink-0" style={{ background: chatLigado ? '#f97316' : '#6b7280' }}>
                    <span className="absolute top-1 w-4 h-4 bg-white rounded-full transition-all" style={{ left: chatLigado ? 'calc(100% - 20px)' : 4 }} />
                </button>
            </section>

            {/* whatsapp */}
            <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-[14px] font-black" style={{ color: cor.texto }}>Avisos pelo WhatsApp</p>
                        <p className="text-[12px] mt-0.5" style={{ color: cor.sub }}>{usaWhatsapp ? 'Ativo' : 'Inativo'}</p>
                    </div>
                    <button onClick={() => setUsaWhatsapp((v) => !v)} role="switch" aria-checked={usaWhatsapp} aria-label="Receber avisos pelo WhatsApp"
                        className="relative w-12 h-6 rounded-full flex-shrink-0" style={{ background: usaWhatsapp ? '#16a34a' : '#6b7280' }}>
                        <span className="absolute top-1 w-4 h-4 bg-white rounded-full transition-all" style={{ left: usaWhatsapp ? 'calc(100% - 20px)' : 4 }} />
                    </button>
                </div>
                {usaWhatsapp && (
                    <>
                        <label className="flex flex-col gap-1">
                            <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Seu número com DDD</span>
                            <input type="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="(11) 99999-9999"
                                className="w-full px-4 py-3 rounded-full text-[14px] outline-none" style={{ background: cor.borda, color: cor.texto }} />
                        </label>
                        <button onClick={salvarWhatsapp} disabled={salvando} className="py-3 rounded-full text-[13px] font-black text-white disabled:opacity-60" style={{ background: GRADIENTE }}>
                            {salvando ? 'Salvando…' : 'Salvar WhatsApp'}
                        </button>
                    </>
                )}
                {!usaWhatsapp && perfil.whatsapp && (
                    <button onClick={salvarWhatsapp} className="text-[12px] font-bold" style={{ color: '#dc2626' }}>Remover o número do WhatsApp</button>
                )}
            </section>
        </div>
    )
}
