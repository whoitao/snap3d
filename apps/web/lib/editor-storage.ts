import type { Scene } from '@snap3d/scene'

export interface LocalDraft {
  scene: Scene
  selectedId: string | null
  savedAt: string
  baseRevision: number
}

const keyFor = (projectId: string) => `s3d:editor:${projectId}`

export function loadLocalDraft(projectId: string): LocalDraft | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(keyFor(projectId))
    if (!raw) return null

    const parsed = JSON.parse(raw) as Partial<LocalDraft>
    if (!parsed.scene || typeof parsed.savedAt !== 'string') return null

    return {
      scene: parsed.scene,
      selectedId: typeof parsed.selectedId === 'string' ? parsed.selectedId : null,
      savedAt: parsed.savedAt,
      baseRevision: typeof parsed.baseRevision === 'number' ? parsed.baseRevision : 1,
    }
  } catch {
    return null
  }
}

/**
 * 本地草稿必须与项目类型一致：编辑器 store 是模块级单例，
 * 切换项目时旧项目的场景可能在异步加载完成前被写进新项目的草稿。
 * 旧草稿缺 projectType 时按兼容处理，避免误删历史数据。
 */
export function isLocalDraftCompatible(draft: LocalDraft, projectTypeCode: string): boolean {
  const draftType = (draft.scene as { projectType?: unknown }).projectType
  return typeof draftType !== 'string' || draftType === projectTypeCode
}

export function saveLocalDraft(projectId: string, draft: LocalDraft): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(keyFor(projectId), JSON.stringify(draft))
  } catch {
    // 本地存储满或被禁用时不影响编辑。
  }
}

export function clearLocalDraft(projectId: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(keyFor(projectId))
  } catch {
    // ignore
  }
}

/** 访客作品登录认领：登录前暂存，工作台登录后创建云端项目。 */
const PENDING_GUEST_KEY = 's3d:guest-pending'

export interface PendingGuestProject {
  name: string
  projectTypeId: string
  /** 访客认领时写入的目标版本场景（v2/v3 均可，服务端按写入口径校验）。 */
  scene: Scene | Record<string, unknown>
  savedAt: string
}

export function savePendingGuestProject(value: PendingGuestProject): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(PENDING_GUEST_KEY, JSON.stringify(value))
  } catch {
    // ignore
  }
}

export function loadPendingGuestProject(): PendingGuestProject | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.localStorage.getItem(PENDING_GUEST_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PendingGuestProject>
    if (!parsed.scene || !parsed.projectTypeId || typeof parsed.name !== 'string') return null
    return {
      name: parsed.name,
      projectTypeId: parsed.projectTypeId,
      scene: parsed.scene,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : new Date().toISOString(),
    }
  } catch {
    return null
  }
}

export function clearPendingGuestProject(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(PENDING_GUEST_KEY)
  } catch {
    // ignore
  }
}
