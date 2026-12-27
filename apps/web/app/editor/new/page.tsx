import {
  formatWebMessage,
  getWebMessages,
  type ProjectDetail,
  type PublicAssetPreset,
  type PublicProjectType,
  type PublicSceneTemplate,
} from '@snap3d/shared'

import { EditorShell } from '@/components/editor/editor-shell'
import applianceGuestScene from '@/lib/guest-scenes/appliance.json'
import { buildStarterScene } from '@/lib/starter-scene'
import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'
import { serverApiFetch } from '@/lib/server-api'

interface NewEditorPageProps {
  searchParams: Promise<{ type?: string }>
}

const EMPTY_UUID = '00000000-0000-0000-0000-000000000000'

/**
 * 免登录试用场景：内置在代码里的场景副本，不依赖任何项目数据。
 * appliance 使用自行车演示场景；其它类型回退代码内置模板。
 */
const GUEST_SCENES: Record<string, Record<string, unknown>> = {
  appliance: applianceGuestScene as unknown as Record<string, unknown>,
}

/**
 * 免登录演示场景的种子版本。更换内置场景时递增：
 * 访客草稿按 project.id 存在浏览器里，沿用旧 ID 会让旧演示场景覆盖新种子
 * （例如历史冰箱演示草稿会盖住现在的自行车场景）。
 */
const GUEST_SCENE_SEED = 'bike-2026-12-08'

/** 免登录模板编辑器：打开即进入模板场景，作品只保存在当前浏览器。 */
export default async function NewEditorPage({ searchParams }: NewEditorPageProps) {
  const [{ type }, session, preferences] = await Promise.all([
    searchParams,
    getWebSession(),
    getWebPreferences(),
  ])
  const localeQuery = `locale=${encodeURIComponent(preferences.locale)}`
  const result = await serverApiFetch<{ items: PublicProjectType[] }>(
    `/v1/project-types?${localeQuery}`,
  )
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

  const [assets, templates] = await Promise.all([
    projectType.code === 'interior'
      ? serverApiFetch<{ items: PublicAssetPreset[] }>(
          `/v1/library/assets?projectTypeId=${encodeURIComponent(projectType.id)}&limit=200&${localeQuery}`,
        ).then((result) => result.data?.items ?? [])
      : Promise.resolve([]),
    // C1.5：新建起点优先读模板表；接口失败时 items 为空，自动回退代码模板。
    serverApiFetch<{ items: PublicSceneTemplate[] }>(
      `/v1/templates?projectTypeId=${encodeURIComponent(projectType.id)}&${localeQuery}`,
    ).then((result) => result.data?.items ?? []),
  ])

  const now = new Date().toISOString()
  const scene =
    GUEST_SCENES[projectType.code] ??
    buildStarterScene(projectType.code, {
      camera: projectType.config.defaultCamera,
      unitScale: projectType.config.exportDefaults.unitScale,
      assets,
      templateScene: templates[0]?.scene ?? null,
    })

  const project: ProjectDetail = {
    id: `guest:${projectType.code}:${GUEST_SCENE_SEED}`,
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
    schemaVersion: typeof scene.schemaVersion === 'number' ? scene.schemaVersion : 2,
    scene,
    lastSavedAt: null,
    createdAt: now,
    updatedAt: now,
  }

  return <EditorShell project={project} user={session?.user ?? null} mode="guest" />
}
