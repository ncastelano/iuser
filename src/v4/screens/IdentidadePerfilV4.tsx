'use client'
// Identidade do perfil na v4 (painel do perfil → Informações, /homepage/painel-perfil/configurar): nome, endereço (@) e descrição (até 500).
// Grava por saveOwnProfile (regra do CLAUDE.md: nunca upsert em profiles) e confere o endereço livre como a v3 (checkSlugAvailability).
// Foto de perfil e localização ficam nos editores próprios por enquanto.
import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@/v4/useRouterV4'
import { ChevronLeft } from 'lucide-react'
import { supabase } from '@/lib/supabase/client'
import { toast } from '@/lib/toast'
import { useProfile } from '@/app/contexts/ProfileContext'
import { useTheme } from '@/app/contexts/theme'
import { saveOwnProfile } from '@/lib/saveOwnProfile'
import { checkSlugAvailability } from '@/lib/slugUtils'
import { getAvatarUrl } from '@/lib/avatar'
import { Esqueleto } from '@/v4/Esqueleto'

const LARANJA = '#f97316'
const MAX_DESCRICAO = 500

export default function IdentidadePerfilV4() {
    const router = useRouter()
    const claro = useTheme((s) => s.current) === 'claro-v4'
    const cor = claro
        ? { texto: '#0b0d10', sub: '#71717a', cinza: '#f4f5f7', borda: '#e4e4e7' }
        : { texto: '#ffffff', sub: '#9ca3af', cinza: '#161a20', borda: '#1f242c' }
    const { userId, loading } = useProfile()

    const [carregando, setCarregando] = useState(true)
    const [nome, setNome] = useState('')
    const [endereco, setEndereco] = useState('')
    const [enderecoAtual, setEnderecoAtual] = useState('')
    const [descricao, setDescricao] = useState('')
    const [salvoDescricao, setSalvoDescricao] = useState('')
    const [salvoNome, setSalvoNome] = useState('')
    const [status, setStatus] = useState<'idle' | 'checando' | 'livre' | 'ocupado'>('idle')
    const [salvando, setSalvando] = useState(false)
    // foto: a atual (do banco) e a nova, com prévia antes de salvar (vai para o bucket avatars, como a v3)
    const [fotoAtual, setFotoAtual] = useState<string | null>(null)
    const [arquivoFoto, setArquivoFoto] = useState<File | null>(null)
    const [previaFoto, setPreviaFoto] = useState<string | null>(null)
    const [salvandoFoto, setSalvandoFoto] = useState(false)
    const inputFoto = useRef<HTMLInputElement>(null)

    useEffect(() => {
        if (!userId) { if (!loading) setCarregando(false); return }
        let vivo = true
        supabase.from('my_profile').select('name, profileSlug, description, avatar_url').eq('id', userId).maybeSingle().then(({ data }) => {
            if (!vivo) return
            const p = data as { name: string | null; profileSlug: string | null; description: string | null } | null
            setNome(p?.name || ''); setSalvoNome(p?.name || '')
            setEndereco(p?.profileSlug || ''); setEnderecoAtual(p?.profileSlug || '')
            setDescricao(p?.description || ''); setSalvoDescricao(p?.description || '')
            setFotoAtual(getAvatarUrl(supabase, (data as { avatar_url?: string | null } | null)?.avatar_url ?? null) || null)
            setCarregando(false)
        })
        return () => { vivo = false }
    }, [userId, loading])

    // o endereço livre (com atraso, como a v3): o próprio endereço atual não conta como ocupado
    useEffect(() => {
        if (!endereco || endereco === enderecoAtual) { setStatus('idle'); return }
        setStatus('checando')
        const t = setTimeout(async () => {
            const r = await checkSlugAvailability(endereco, { excludeProfileId: userId || undefined, skipProductCheck: true })
            setStatus(r.available ? 'livre' : 'ocupado')
        }, 600)
        return () => clearTimeout(t)
    }, [endereco, enderecoAtual, userId])

    // prévia da foto escolhida (antes de salvar)
    useEffect(() => {
        if (!arquivoFoto) { setPreviaFoto(null); return }
        const u = URL.createObjectURL(arquivoFoto)
        setPreviaFoto(u)
        return () => URL.revokeObjectURL(u)
    }, [arquivoFoto])

    if (carregando) return <Esqueleto className="h-[260px] w-full rounded-3xl" />
    if (!userId) return <div className="mt-6 rounded-3xl p-6 text-center" style={{ background: cor.cinza }}><p className="text-[14px] font-black">Entre na sua conta para editar o perfil.</p></div>

    const enderecoOk = endereco.length >= 3 && (endereco === enderecoAtual || status === 'livre')
    const mudou = nome.trim() !== salvoNome || descricao !== salvoDescricao || endereco !== enderecoAtual
    const podeSalvar = mudou && nome.trim().length >= 2 && enderecoOk && descricao.length <= MAX_DESCRICAO && !salvando && status !== 'checando'

    const salvarFoto = async () => {
        if (!arquivoFoto || !userId) return
        setSalvandoFoto(true)
        const ext = (arquivoFoto.name.split('.').pop() || 'jpg').toLowerCase()
        const nomeArquivo = `${userId}-${Date.now()}.${ext}`
        const { error: erroEnvio } = await supabase.storage.from('avatars').upload(nomeArquivo, arquivoFoto, { upsert: true })
        if (erroEnvio) { setSalvandoFoto(false); toast.error('Não deu para enviar a foto', { description: erroEnvio.message }); return }
        const caminhoPublico = supabase.storage.from('avatars').getPublicUrl(nomeArquivo).data.publicUrl
        const { error } = await saveOwnProfile(supabase, userId, { avatar_url: caminhoPublico })
        setSalvandoFoto(false)
        if (error) { toast.error('Não deu para trocar a foto: ' + error.message); return }
        setFotoAtual(caminhoPublico)
        setArquivoFoto(null)
        toast.success('Foto atualizada')
    }

    const salvar = async () => {
        setSalvando(true)
        const valores = { name: nome.trim(), profileSlug: endereco.trim().toLowerCase(), description: descricao.trim() || null }
        const { error } = await saveOwnProfile(supabase, userId, valores)
        setSalvando(false)
        if (error) { toast.error('Erro ao salvar: ' + error.message); return }
        const mudouEndereco = valores.profileSlug !== enderecoAtual
        setSalvoNome(valores.name); setSalvoDescricao(descricao); setEnderecoAtual(valores.profileSlug); setEndereco(valores.profileSlug)
        toast.success('Perfil atualizado!')
        if (mudouEndereco) router.replace('/homepage/painel-perfil')
    }

    const campo = { background: cor.borda, color: cor.texto }
    return (
        <div className="flex flex-col gap-3 mt-2">
            <div className="flex items-center gap-3 pr-14">
                <button type="button" onClick={() => (window.history.length > 1 ? router.back() : router.push('/homepage/painel-perfil'))} aria-label="Voltar" className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: cor.cinza, color: cor.texto }}><ChevronLeft size={20} /></button>
                <p className="text-[16px] font-black">Informações do perfil</p>
            </div>

            <section className="rounded-3xl p-4 flex flex-col gap-3" style={{ background: cor.cinza }}>
                <p className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Foto</p>
                <div className="flex items-center gap-3">
                    <span className="w-16 h-16 rounded-full overflow-hidden flex items-center justify-center flex-shrink-0 text-[12px] font-black" style={{ background: cor.borda, color: cor.sub }}>
                        {(previaFoto || fotoAtual) ? <img src={previaFoto || fotoAtual || ''} alt="" className="w-full h-full object-cover" /> : 'Sem foto'}
                    </span>
                    <span className="min-w-0 flex-1 flex flex-col gap-2">
                        <button type="button" onClick={() => inputFoto.current?.click()} className="h-10 rounded-xl text-[13px] font-black" style={campo}>Escolher foto</button>
                        {arquivoFoto && <button type="button" onClick={salvarFoto} disabled={salvandoFoto} className="h-10 rounded-xl text-[13px] font-black text-white disabled:opacity-50" style={{ background: LARANJA }}>{salvandoFoto ? 'Enviando…' : 'Salvar foto'}</button>}
                    </span>
                </div>
                <input ref={inputFoto} type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) setArquivoFoto(f); e.target.value = '' }} />
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Nome</span>
                    <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Seu nome" className="h-11 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
                </label>
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }}>Endereço (@)</span>
                    <input value={endereco} onChange={(e) => setEndereco(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} placeholder="seu-nome" className="h-11 rounded-xl px-3 text-[13.5px] font-semibold outline-none" style={campo} />
                    <span className="text-[11.5px] font-bold" style={{ color: status === 'ocupado' ? '#dc2626' : status === 'livre' ? '#16a34a' : cor.sub }}>
                        {status === 'checando' ? 'Verificando…' : status === 'ocupado' ? 'Esse endereço já está em uso' : status === 'livre' ? 'Endereço disponível' : `iuser.com.br/${endereco || 'seu-nome'}`}
                    </span>
                </label>
            </section>

            <section className="rounded-3xl p-4 flex flex-col gap-2" style={{ background: cor.cinza }}>
                <label className="text-[11px] font-black uppercase tracking-wider" style={{ color: cor.sub }} htmlFor="descricao-perfil">Sobre você</label>
                <textarea id="descricao-perfil" value={descricao} onChange={(e) => setDescricao(e.target.value)} rows={5} placeholder="Conte quem você é e o que faz." className="rounded-2xl px-3 py-2.5 text-[13.5px] font-semibold outline-none resize-none" style={campo} />
                <p className="text-[11px] font-semibold text-right" style={{ color: descricao.length > MAX_DESCRICAO ? '#dc2626' : cor.sub }}>{descricao.length}/{MAX_DESCRICAO}</p>
            </section>

            <button type="button" onClick={() => router.push('/homepage/painel-perfil/agenda')} className="h-12 rounded-full text-[13.5px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Horário de atendimento</button>

            <button type="button" onClick={() => router.push('/homepage/painel-perfil/bordas')} className="h-12 rounded-full text-[13.5px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Bordas da foto</button>

            <button type="button" onClick={() => router.push('/homepage/painel-perfil/servicos')} className="h-12 rounded-full text-[13.5px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Meus serviços</button>

            <button type="button" onClick={() => router.push('/homepage/painel-perfil/publicacoes')} className="h-12 rounded-full text-[13.5px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Minhas publicações</button>

            <button type="button" onClick={() => router.push('/homepage/painel-perfil/localizacao')} className="h-12 rounded-full text-[13.5px] font-black" style={{ background: cor.cinza, color: cor.texto }}>Localização e visibilidade</button>

            <button type="button" disabled={!podeSalvar} onClick={salvar} className="h-12 rounded-full text-[14px] font-black text-white disabled:opacity-40" style={{ background: `linear-gradient(135deg, ${LARANJA}, #dc2626)` }}>
                {salvando ? 'Salvando…' : 'Salvar informações'}
            </button>
        </div>
    )
}
