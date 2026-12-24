import { fitWallOpenings, isWallGeometry, type WallOpening } from '@snap3d/shared'
import {
  composeSceneV3,
  normalizeSceneForRuntime,
  type Scene,
  type SceneV3Presentation,
  type SceneValidationLimits,
} from '@snap3d/scene'

/**
 * v2 编辑底稿允许保留 v3 增量几何（procedural / model），但 v2 schema 只认
 * primitive。只要底稿里出现非 primitive 几何，就先合成为 v3 再走 v3 校验，
 * 避免先走 v2 normalize 时被判定为坏数据、整体回落到默认场景。
 */
function hasV3Geometry(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const nodes = (value as { nodes?: unknown }).nodes
  if (!Array.isArray(nodes)) return false
  return nodes.some((node) => {
    if (!node || typeof node !== 'object') return false
    const geometry = (node as { geometry?: unknown }).geometry
    return (
      !!geometry &&
      typeof geometry === 'object' &&
      (geometry as { kind?: unknown }).kind !== 'primitive'
    )
  })
}

/**
 * 草稿里的墙体洞口可能是旧尺寸下保存的（墙体被缩小、旧版 UI 允许贴边等）。
 * 载入时把洞口收进墙体，避免一个洞口让整份草稿合成失败、场景回退到默认值。
 */
function repairDraftWalls(value: Scene): {
  scene: Scene
  repairedWalls: number
  droppedOpenings: number
} | null {
  let repairedWalls = 0
  let droppedOpenings = 0
  const nodes = value.nodes.map((node) => {
    if (node.type !== 'mesh' || !isWallGeometry(node.geometry)) return node
    const current: WallOpening[] = node.geometry.openings
    const next = fitWallOpenings(node.geometry.params.width, node.geometry.params.height, current)
    if (JSON.stringify(current) === JSON.stringify(next)) return node
    repairedWalls += 1
    droppedOpenings += current.length - next.length
    return { ...node, geometry: { ...node.geometry, openings: next } }
  })
  if (repairedWalls === 0) return null
  return { scene: { ...value, nodes }, repairedWalls, droppedOpenings }
}

function formatSceneIssues(issues: readonly { path: PropertyKey[]; message: string }[]): string[] {
  return issues
    .slice(0, 5)
    .map((issue) => `${issue.path.map(String).join('.') || '(root)'}: ${issue.message}`)
}

/**
 * 本地草稿按 v2 底稿存储；含 v3 增量几何时先合成 v3，
 * 否则 normalizeScene 会按 v2 内置几何校验失败并整体回落到默认场景。
 */
export function normalizeDraftForRuntime(
  value: Scene,
  fallback: Scene,
  presentation: SceneV3Presentation,
  limits?: SceneValidationLimits,
) {
  if (hasV3Geometry(value)) {
    const composed = composeSceneV3(value, presentation, limits)
    if (composed.success) return normalizeSceneForRuntime(composed.data, fallback)

    const repaired = repairDraftWalls(value)
    if (repaired) {
      const retry = composeSceneV3(repaired.scene, presentation, limits)
      if (retry.success) {
        console.warn('[snap3d-web] local draft wall openings repaired', {
          walls: repaired.repairedWalls,
          droppedOpenings: repaired.droppedOpenings,
        })
        return normalizeSceneForRuntime(retry.data, fallback)
      }
    }

    console.warn('[snap3d-web] local draft compose failed', formatSceneIssues(composed.issues))
  }
  return normalizeSceneForRuntime(value, fallback)
}
