import {
  formatWebMessage,
  getWebMessages,
  type ProjectDetail,
  type PublicAssetPreset,
  type PublicProjectType,
  type PublicSceneTemplate,
  type PublicShowcase,
} from '@snap3d/shared'

import { EditorShell } from '@/components/editor/editor-shell'
import { buildStarterScene } from '@/lib/starter-scene'
import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'
import { serverApiFetch } from '@/lib/server-api'

interface NewEditorPageProps {
  searchParams: Promise<{ type?: string }>
}

const EMPTY_UUID = '00000000-0000-0000-0000-000000000000'

/** 免登录试用场景取自对应类型的公开发布快照；缺失时回退到代码内置模板。 */
const GUEST_TEMPLATE_SLUGS: Record<string, string> = {
  appliance: 'appliance-showcase',
}

/** 免登录模板编辑器：打开即进入模板场景，作品只保存在当前浏览器。 */
export default async function NewEditorPage({ searchParams }: NewEditorPageProps) {
  const [{ type }, session, preferences, result] = await Promise.all([
    searchParams,
    getWebSession(),
    getWebPreferences(),
    serverApiFetch<{ items: PublicProjectType[] }>('/v1/project-types'),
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

  const templateSlug = GUEST_TEMPLATE_SLUGS[projectType.code]
  const showcase = templateSlug
    ? (await serverApiFetch<PublicShowcase>(`/v1/showcase/${encodeURIComponent(templateSlug)}`))
        .data
    : null

  const [assets, templates] = await Promise.all([
    projectType.code === 'interior'
      ? serverApiFetch<{ items: PublicAssetPreset[] }>(
          `/v1/library/assets?projectTypeId=${encodeURIComponent(projectType.id)}&limit=200`,
        ).then((result) => result.data?.items ?? [])
      : Promise.resolve([]),
    // C1.5：新建起点优先读模板表；接口失败时 items 为空，自动回退代码模板。
    serverApiFetch<{ items: PublicSceneTemplate[] }>(
      `/v1/templates?projectTypeId=${encodeURIComponent(projectType.id)}&locale=${encodeURIComponent(preferences.locale)}`,
    ).then((result) => result.data?.items ?? []),
  ])

  const now = new Date().toISOString()
  const scene =
    showcase?.scene ??
    buildStarterScene(projectType.code, {
      camera: projectType.config.defaultCamera,
      unitScale: projectType.config.exportDefaults.unitScale,
      assets,
      templateScene: templates[0]?.scene ?? null,
    })

  const project: ProjectDetail = {
    id: `guest:${projectType.code}`,
    ownerId: session?.user.id ?? EMPTY_UUID,
    name:
      showcase?.name ?? formatWebMessage(messages.editorTemplateName, { type: projectType.name }),
    description: null,
    projectTypeId: projectType.id,
    projectTypeCode: projectType.code,
    projectTypeName: projectType.name,
    status: 'draft',
    visibility: 'private',
    thumbnailUrl: null,
    revision: 0,
    schemaVersion: typeof scene.schemaVersion === 'number' ? scene.schemaVersion : 2,
    scene,
    lastSavedAt: null,
    createdAt: now,
    updatedAt: now,
  }

  return <EditorShell project={project} user={session?.user ?? null} mode="guest" />
}
