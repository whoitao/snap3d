import { getWebMessages } from '@snap3d/shared'
import { redirect } from 'next/navigation'

import { SiteFooter } from '@/components/site-footer'
import { WorkspacePanel } from '@/components/workspace-panel'
import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'

export default async function WorkspacePage() {
  const [{ locale }, session] = await Promise.all([getWebPreferences(), getWebSession()])

  if (!session) {
    redirect('/login?next=%2Fworkspace')
  }

  const messages = getWebMessages(locale)

  return (
    <>
      <main className="container main-content workspace-main">
        <WorkspacePanel />
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
