import { getWebMessages } from '@snap3d/shared'
import { redirect } from 'next/navigation'

import { SiteFooter } from '@/components/site-footer'
import { UserPanel } from '@/components/user-panel'
import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'

export default async function UserPage() {
  const [{ locale }, session] = await Promise.all([getWebPreferences(), getWebSession()])

  if (!session) {
    redirect('/login?next=%2Fuser')
  }

  const messages = getWebMessages(locale)

  return (
    <>
      <main className="container main-content">
        <UserPanel user={session.user} />
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
