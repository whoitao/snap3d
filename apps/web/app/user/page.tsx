import { redirect } from 'next/navigation'

import { UserPanel } from '@/components/user-panel'
import { getWebSession } from '@/lib/session'

export default async function UserPage() {
  const session = await getWebSession()

  if (!session) {
    redirect('/login?next=%2Fuser')
  }

  return (
    <main className="container main-content">
      <UserPanel user={session.user} />
    </main>
  )
}
