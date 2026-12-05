import {
  composeSceneV3,
  normalizeSceneForRuntime,
  type Scene,
  type SceneV3Presentation,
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
 * 本地草稿按 v2 底稿存储；含 v3 增量几何时先合成 v3，
 * 否则 normalizeScene 会按 v2 内置几何校验失败并整体回落到默认场景。
 */
export function normalizeDraftForRuntime(
  value: Scene,
  fallback: Scene,
  presentation: SceneV3Presentation,
) {
  if (hasV3Geometry(value)) {
    const composed = composeSceneV3(value, presentation)
    if (composed.success) return normalizeSceneForRuntime(composed.data, fallback)
  }
  return normalizeSceneForRuntime(value, fallback)
}
