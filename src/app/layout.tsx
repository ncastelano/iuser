// app/layout.tsx

import type { Viewport, Metadata } from 'next'
import { jsonLdHtml } from '@/lib/jsonLd'
import { Providers } from './providers'
import './globals.css'
import StagingBanner from '@/components/StagingBanner'

// Ambiente de TESTE (staging): banco separado, dados fictícios. Nunca indexar no Google.
const IS_STAGING = process.env.NEXT_PUBLIC_APP_ENV === 'staging'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Trava o zoom em 1x — sem isso, tocar em um <input> com fonte menor que
  // 16px (vários no app usam text-xs/text-sm) faz o Safari/Chrome mobile
  // dar zoom automático ao focar, e às vezes não volta sozinho ao sair do
  // campo (ex: /pedir-motorista), deixando a página com zoom até recarregar.
  maximumScale: 1,
  userScalable: false,
  // Cor inicial (antes do JS assumir) igual ao fundo do tema claro, que é o
  // padrão - dali em diante o ThemeColorSync mantém isso acompanhando o
  // tema que a pessoa estiver usando (claro/escuro).
  themeColor: '#ffffff',
  colorScheme: 'light',
  viewportFit: 'cover',
}

export const metadata: Metadata = {
  metadataBase: new URL('https://www.iuser.com.br'),
  title: 'iUser | Mostre o que você tem de melhor!',
  description: 'iUser: Mostre o que você tem de melhor!',
  alternates: {
    canonical: 'https://www.iuser.com.br',
  },
  verification: {
    google: 'lUgD-IyItAD8DLPH6GiHQxOcIXArO5WVoqV-yAZFXQk',
  },
  icons: {
    icon: [
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon.ico' },
    ],
    shortcut: '/favicon.ico',
    apple: [
      { url: '/apple-touch-icon.png' },
    ],
  },
  manifest: '/manifest.json',
  openGraph: {
    title: 'iUser | Mostre o que você tem de melhor!',
    description: 'Tudo o que você precisa está aqui!',
    url: 'https://www.iuser.com.br',
    siteName: 'iuser.com.br',
    images: [
      {
        // Imagem pequena e quadrada: a maioria dos apps (WhatsApp, Telegram,
        // iMessage) só mostra a logo do lado do texto quando o og:image é
        // pequeno (menos de 300px de largura) — com uma imagem grande (a antiga era 1254x1254) eles
        // preferem exibir a imagem inteira em cima, como banner.
        url: '/logo-preview-thumb.png',
        width: 200,
        height: 200,
        alt: 'iUser',
        type: 'image/png',
      },
    ],
    type: 'website',
    locale: 'pt_BR',
  },
  twitter: {
    card: 'summary',
    title: 'iUser | Mostre o que você tem de melhor!',
    description: 'Tudo o que você precisa está aqui!',
    images: ['/logo-preview-thumb.png'],
  },
  robots: IS_STAGING ? { index: false, follow: false } : {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
}

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'iUser',
  url: 'https://www.iuser.com.br',
  logo: 'https://www.iuser.com.br/logo-512.png',
  description: 'iUser: Mostre o que você tem de melhor!',
}

const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'iUser',
  url: 'https://www.iuser.com.br',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="pt-BR" className="light" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdHtml(organizationJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdHtml(websiteJsonLd) }}
        />
        <StagingBanner />
        <Providers>
          {children}
        </Providers>
      </body>
    </html>
  )
}
