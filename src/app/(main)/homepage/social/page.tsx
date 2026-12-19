// app/(main)/homepage/social/page.tsx
// Social na v4 (aba "Agora no mundo"). Só compõe a tela v4. As abas "Quem eu sigo" e "Quem me segue" seguem na v3 por enquanto.
import SocialV4 from '@/v4/screens/SocialV4'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Social · iUser',
}

export default function Page() {
  return <SocialV4 />
}
