import { getWebMessages } from '@snap3d/shared'

import { DownloadContent } from '@/components/download-content'
import { SiteFooter } from '@/components/site-footer'
import { getWebPreferences } from '@/lib/server-preferences'

export default async function DownloadPage() {
  const { locale } = await getWebPreferences()
  const messages = getWebMessages(locale)

  return (
    <>
      <main className="container main-content">
        <DownloadContent messages={messages} />
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
