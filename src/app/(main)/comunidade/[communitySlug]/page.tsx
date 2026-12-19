import CommunityRoomClient from './CommunityRoomClient'

export default function Page({ v4 = false }: { v4?: boolean } = {}) {
    return <CommunityRoomClient v4={v4} />
}
