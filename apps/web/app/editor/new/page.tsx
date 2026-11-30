import {
  formatWebMessage,
  getWebMessages,
  type ProjectDetail,
  type PublicProjectType,
} from '@snap3d/shared'
import { createTemplateScene } from '@snap3d/scene'

import { EditorShell } from '@/components/editor/editor-shell'
import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'
import { serverApiFetch } from '@/lib/server-api'

interface NewEditorPageProps {
  searchParams: Promise<{ type?: string }>
}

const EMPTY_UUID = '00000000-0000-0000-0000-000000000000'

/** 免登录模板编辑器：打开即进入模板场景，作品只保存在当前浏览器。 */
export default async function NewEditorPage({ searchParams }: NewEditorPageProps) {
  const [{ type }, session, preferences, result] = await Promise.all([
    searchParams,
    getWebSession(),
    getWebPreferences(),
    serverApiFetch<{ items: PublicProjectType[] }>('/api/v1/project-types'),
  ])
  const messages = getWebMessages(preferences.locale)

  const types = result.data?.items ?? []
  const requested = typeof type === 'string' && type ? type : 'generic'
  const projectType = types.find((item) => item.code === requested) ?? types[0]

  if (!projectType) {
    return (
      <main className="editor-loading">
        <p>{messages.loadProjectTypesFailed}</p>
      </main>
    )
  }

  const now = new Date().toISOString()
  const project: ProjectDetail = {
    id: `guest:${projectType.code}`,
    ownerId: session?.user.id ?? EMPTY_UUID,
    name: formatWebMessage(messages.editorTemplateName, { type: projectType.name }),
    description: null,
    projectTypeId: projectType.id,
    projectTypeCode: projectType.code,
    projectTypeName: projectType.name,
    status: 'draft',
    visibility: 'private',
    thumbnailUrl: null,
    revision: 0,
    schemaVersion: 1,
    scene: createTemplateScene(projectType.code, {
      camera: projectType.config.defaultCamera,
    }),
    lastSavedAt: null,
    createdAt: now,
    updatedAt: now,
  }

  return <EditorShell project={project} user={session?.user ?? null} mode="guest" />
}
