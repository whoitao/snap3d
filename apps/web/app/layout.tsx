import '@snap3d/ui/tokens.css'

import { isRtlLanguage, resolveWebLocale } from '@snap3d/shared'
import { Analytics } from '@vercel/analytics/react'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import { DesktopOpenScene } from '@/components/desktop-open-scene'
import { DesktopRuntime } from '@/components/desktop-runtime'
import { DesktopSidebar } from '@/components/desktop-sidebar'
import { SiteHeader } from '@/components/site-header'
import { WebPreferencesProvider } from '@/components/preferences-provider'
import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'

import './globals.css'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Snap3D · 轻量级 3D 建模工具',
  description: '拖拽基础素材、调整参数，在分钟级完成 3D 模型组合与场景布置。',
  icons: {
    icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
  },
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [{ locale, themeMode, resolvedTheme }, session] = await Promise.all([
    getWebPreferences(),
    getWebSession(),
  ])

  return (
    <html
      lang={locale}
      dir={isRtlLanguage(resolveWebLocale(locale)) ? 'rtl' : 'ltr'}
      data-theme={resolvedTheme}
      style={{ colorScheme: resolvedTheme }}
    >
      <body>
        <WebPreferencesProvider
          initialLocale={locale}
          initialThemeMode={themeMode}
          initialResolvedTheme={resolvedTheme}
        >
          <div className="page">
            <SiteHeader user={session?.user ?? null} />
            <DesktopSidebar user={session?.user ?? null} />
            {children}
          </div>
          <DesktopRuntime />
          <DesktopOpenScene />
        </WebPreferencesProvider>
        <Analytics />
      </body>
    </html>
  )
}
