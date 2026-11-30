import type { ProjectDetail } from '@snap3d/shared'
import { redirect } from 'next/navigation'

import { EditorShell } from '@/components/editor/editor-shell'
import { getWebSession } from '@/lib/session'
import { serverApiFetch } from '@/lib/server-api'

interface EditorPageProps {
  params: Promise<{ id: string }>
}

export default async function EditorPage({ params }: EditorPageProps) {
  const [{ id }, session] = await Promise.all([params, getWebSession()])

  if (!session) {
    redirect(`/login?next=${encodeURIComponent(`/editor/${id}`)}`)
  }

  const result = await serverApiFetch<ProjectDetail>(`/api/v1/projects/${id}`)

  if (result.status === 401) {
    redirect(`/login?next=${encodeURIComponent(`/editor/${id}`)}`)
  }

  if (!result.data) {
    redirect('/workspace')
  }

  return <EditorShell project={result.data} user={session.user} />
}
