import '@snap3d/ui/tokens.css'

import { AntdRegistry } from '@ant-design/nextjs-registry'
import { isRtlLanguage, resolveAdminLocale } from '@snap3d/shared'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { Suspense } from 'react'

import { PreferencesProvider } from '@/components/preferences-provider'
import { getAdminPreferences } from '@/lib/server-preferences'

import './globals.css'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Snap3D · Admin',
  description: 'Snap3D 平台管理后台',
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
  },
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const { locale, themeMode, resolvedTheme } = await getAdminPreferences()

  return (
    <html
      lang={locale}
      dir={isRtlLanguage(resolveAdminLocale(locale)) ? 'rtl' : 'ltr'}
      data-theme={resolvedTheme}
      style={{ colorScheme: resolvedTheme }}
    >
      <body style={{ margin: 0 }}>
        <Suspense>
          <AntdRegistry>
            <PreferencesProvider
              initialLocale={locale}
              initialThemeMode={themeMode}
              initialResolvedTheme={resolvedTheme}
            >
              {children}
            </PreferencesProvider>
          </AntdRegistry>
        </Suspense>
      </body>
    </html>
  )
}
