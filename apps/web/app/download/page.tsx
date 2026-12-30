import { getWebMessages } from '@snap3d/shared'
import type { Metadata } from 'next'

import { DownloadContent } from '@/components/download-content'
import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/json-ld'
import { buildBreadcrumbLd } from '@/lib/breadcrumb'
import { buildPageMetadata } from '@/lib/page-metadata'
import { getWebPreferences } from '@/lib/server-preferences'

export async function generateMetadata(): Promise<Metadata> {
  const { locale, localeExplicit } = await getWebPreferences()
  const messages = getWebMessages(locale)

  return buildPageMetadata({
    title: `${messages.appName} · ${messages.navDownload}`,
    description: messages.homeSubtitle,
    locale,
    localeExplicit,
    path: '/download',
  })
}

export default async function DownloadPage() {
  const { locale } = await getWebPreferences()
  const messages = getWebMessages(locale)
  const breadcrumbLd = buildBreadcrumbLd(locale, [
    { name: messages.navHome, path: '/' },
    { name: messages.navDownload, path: '/download' },
  ])

  return (
    <>
      <JsonLd data={breadcrumbLd} />
      <main className="container main-content">
        <DownloadContent messages={messages} />
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
