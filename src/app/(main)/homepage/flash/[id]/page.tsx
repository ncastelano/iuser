// /homepage/flash/<id> — informações da postagem do flash (o dono vê as visualizações, quem viu e edita o texto).
import FlashInfoV4 from '@/v4/screens/FlashInfoV4'

export default async function V4Page({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params
    return <FlashInfoV4 id={id} />
}
