import { redirect } from 'next/navigation'

import { WorkspacePanel } from '@/components/workspace-panel'
import { getWebSession } from '@/lib/session'

export default async function WorkspacePage() {
  const session = await getWebSession()

  if (!session) {
    redirect('/login?next=%2Fworkspace')
  }

  return (
    <main className="container main-content">
      <WorkspacePanel />
    </main>
  )
}
