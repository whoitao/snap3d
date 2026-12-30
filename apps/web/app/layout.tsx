import '@snap3d/ui/tokens.css'

import { getWebMessages, isRtlLanguage } from '@snap3d/shared'
import { Analytics } from '@vercel/analytics/react'
import type { Metadata } from 'next'
import type { ReactNode } from 'react'

import { DesktopOpenScene } from '@/components/desktop-open-scene'
import { DesktopRuntime } from '@/components/desktop-runtime'
import { DesktopSidebar } from '@/components/desktop-sidebar'
import { JsonLd } from '@/components/json-ld'
import { MaintenanceNotice } from '@/components/maintenance-notice'
import { SiteHeader } from '@/components/site-header'
import { WebPreferencesProvider } from '@/components/preferences-provider'
import { toOgLocale } from '@/lib/locale-routing'
import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'
import { getSiteSettings, isMaintenanceActive } from '@/lib/site-settings'
import { DEFAULT_OG_IMAGE, SITE_NAME, SITE_URL } from '@/lib/site'

import './globals.css'

export const dynamic = 'force-dynamic'

export async function generateMetadata(): Promise<Metadata> {
  const [{ locale }, settings] = await Promise.all([getWebPreferences(), getSiteSettings()])
  const messages = getWebMessages(locale)
  const title = `${messages.appName} · ${messages.homeEyebrow}`
  const maintenance = isMaintenanceActive(settings)

  // 站长平台验证码：环境变量存在时才输出对应 meta 标签（Google / Bing / 百度）。
  const verification: Metadata['verification'] = {}
  const googleVerification = process.env.GOOGLE_SITE_VERIFICATION
  const bingVerification = process.env.BING_SITE_VERIFICATION
  const baiduVerification = process.env.BAIDU_SITE_VERIFICATION
  if (googleVerification) verification.google = googleVerification
  if (bingVerification || baiduVerification) {
    verification.other = {}
    if (bingVerification) verification.other['msvalidate.01'] = bingVerification
    if (baiduVerification) verification.other['baidu-site-verification'] = baiduVerification
  }

  return {
    metadataBase: new URL(SITE_URL),
    title,
    description: messages.homeSubtitle,
    applicationName: SITE_NAME,
    ...(maintenance ? { robots: { index: false, follow: false } } : {}),
    ...(Object.keys(verification).length > 0 ? { verification } : {}),
    icons: {
      icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }],
    },
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      title,
      description: messages.homeSubtitle,
      locale: toOgLocale(locale),
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: messages.homeSubtitle,
      images: [DEFAULT_OG_IMAGE.url],
    },
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [{ locale, themeMode, resolvedTheme }, session, settings] = await Promise.all([
    getWebPreferences(),
    getWebSession(),
    getSiteSettings(),
  ])
  const messages = getWebMessages(locale)
  const maintenance = isMaintenanceActive(settings)
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/favicon.svg`,
      sameAs: ['https://github.com/whoitao/snap3d'],
      contactPoint: {
        '@type': 'ContactPoint',
        email: 'whoitao@163.com',
        contactType: 'customer support',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      url: SITE_URL,
      description: messages.homeSubtitle,
      inLanguage: locale,
      publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
    },
  ]

  return (
    <html
      lang={locale}
      dir={isRtlLanguage(locale) ? 'rtl' : 'ltr'}
      data-theme={resolvedTheme}
      style={{ colorScheme: resolvedTheme }}
    >
      <body>
        {maintenance ? (
          <>
            <MaintenanceNotice
              settings={settings}
              locale={locale}
              label={messages.maintenanceLabel}
              siteName={messages.appName}
              defaultMessage={messages.maintenanceDefaultMessage}
            />
            <Analytics />
          </>
        ) : (
          <>
            <JsonLd data={jsonLd} />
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
          </>
        )}
      </body>
    </html>
  )
}
