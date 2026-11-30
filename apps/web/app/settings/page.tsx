import { redirect } from 'next/navigation'

import { SettingsPanel } from '@/components/settings-panel'
import { getWebSession } from '@/lib/session'

export default async function SettingsPage() {
  const session = await getWebSession()

  if (!session) {
    redirect('/login?next=%2Fsettings')
  }

  return (
    <main className="container main-content">
      <SettingsPanel user={session.user} />
    </main>
  )
}
