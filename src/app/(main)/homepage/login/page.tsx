// app/(main)/homepage/login/page.tsx
// Entrar na conta na v4 (remodelado a partir de /login da v3). Só compõe a tela v4.
import LoginV4 from '@/v4/screens/LoginV4'

export const dynamic = 'force-dynamic'

export const metadata = {
  title: 'Entrar · iUser',
  robots: { index: false, follow: false },
}

export default function Page() {
  return <LoginV4 />
}
