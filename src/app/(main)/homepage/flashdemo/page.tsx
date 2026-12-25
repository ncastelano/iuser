// /homepage/flashdemo virou /homepage/flash (o Flash de verdade). Mantido só para não quebrar links antigos.
import { redirect } from 'next/navigation'

export default function Page() {
    redirect('/homepage/flash')
}
