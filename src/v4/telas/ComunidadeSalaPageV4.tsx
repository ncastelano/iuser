// Tela da v4 (ComunidadeSalaPageV4). Antes morava em src/app/(main)/comunidade/[communitySlug]/page.tsx; o arquivo antigo agora só reexporta.
import CommunityRoomClient from '@/v4/telas/CommunityRoomClient'

export default function Page({ v4 = false }: { v4?: boolean } = {}) {
    return <CommunityRoomClient v4={v4} />
}
