// app/(main)/pedir-motorista/page.tsx — /pedir-motorista (o endereço de sempre: avisos, links antigos, IA)
// A corrida de PESSOA é da v4, com preço fechado: este endereço só leva para lá, com o destino que veio no link. Quem foi chamado pelo nome
// (?motorista=<id>) vai para "Chamar <motorista>". Só objeto e animal (?tipo=) seguem na tela antiga, porque a nova leva apenas pessoas.
import { redirect } from 'next/navigation'
import PedirMotoristaScreen from '@/versions/shared/screens/PedirMotoristaScreen'
import { supabaseAdmin } from '@/lib/supabase/admin'

export default async function PedirMotoristaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(await searchParams)) if (typeof v === 'string') q.set(k, v)
    if (q.get('tipo') === 'objeto' || q.get('tipo') === 'animal') return <PedirMotoristaScreen />
    const motorista = q.get('motorista') ?? ''
    q.delete('tipo'); q.delete('motorista')
    const resto = q.toString() ? `?${q}` : ''
    if (/^[0-9a-f-]{36}$/i.test(motorista)) {
        const { data } = await supabaseAdmin.from('profiles').select('profileSlug').eq('id', motorista).maybeSingle()
        if (data?.profileSlug) redirect(`/homepage/chamar/${encodeURIComponent(data.profileSlug)}${resto}`)
    }
    redirect(`/homepage/pedir-motorista${resto}`)
}
