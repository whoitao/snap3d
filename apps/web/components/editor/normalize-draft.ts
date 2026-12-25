import {
  fitWallOpenings,
  fitWedgeOpenings,
  fitTrapezoidWallOpenings,
  fitCylinderWallOpenings,
  hasWallOpenings,
  type WallOpening,
} from '@snap3d/shared'
import {
  composeSceneV3,
  normalizeSceneForRuntime,
  type MeshSceneNodeV3,
  type Scene,
  type SceneNode,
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
    if (node.type !== 'mesh' || !hasWallOpenings(node.geometry)) return node
    const current: WallOpening[] = node.geometry.openings
    const geometry = node.geometry
    const next =
      geometry.shape === 'wedge'
        ? fitWedgeOpenings(geometry.params.width, geometry.params.height, current)
        : geometry.shape === 'trapezoidWall'
          ? fitTrapezoidWallOpenings(geometry.params, current)
          : geometry.shape === 'cylinderWall'
            ? fitCylinderWallOpenings(geometry.params, current)
            : fitWallOpenings(geometry.params.width, geometry.params.height, current)
    if (JSON.stringify(current) === JSON.stringify(next)) return node
    repairedWalls += 1
    droppedOpenings += current.length - next.length
    return { ...node, geometry: { ...node.geometry, openings: next } }
  })
  if (repairedWalls === 0) return null
  return { scene: { ...value, nodes }, repairedWalls, droppedOpenings }
}

/**
 * 旧版本删除节点时不会清理动画轨道 / 相机切换，留下悬空引用。
 * 载入草稿时移除这些引用，避免整份草稿因动画校验失败被丢弃。
 */
function pruneDraftAnimation(value: Scene): {
  scene: Scene
  droppedTracks: number
  droppedCameraCuts: number
} | null {
  const animation = value.animation
  if (!animation) return null

  const byId = new Map(value.nodes.map((node) => [node.id, node]))
  const tracks = animation.tracks.filter((track) => {
    const node = byId.get(track.nodeId)
    if (!node) return false
    if (track.property.startsWith('material.')) {
      return node.type === 'mesh' && Boolean(node.materialId)
    }
    return true
  })
  const cameraCuts = animation.cameraCuts?.filter(
    (cut) => byId.get(cut.cameraId)?.type === 'camera',
  )
  const droppedTracks = animation.tracks.length - tracks.length
  const droppedCameraCuts = (animation.cameraCuts?.length ?? 0) - (cameraCuts?.length ?? 0)
  if (droppedTracks === 0 && droppedCameraCuts === 0) return null

  const nextAnimation = { ...animation, tracks }
  if (cameraCuts && cameraCuts.length > 0) {
    nextAnimation.cameraCuts = cameraCuts
  } else {
    delete nextAnimation.cameraCuts
  }
  return {
    scene: { ...value, animation: nextAnimation },
    droppedTracks,
    droppedCameraCuts,
  }
}

/**
 * 旧版本删除节点时不会清理布尔/裁剪修改器的操作数引用；载入草稿时移除
 * 指向不存在节点的修改器，避免整份草稿因修改器校验失败被丢弃。
 */
function pruneDraftModifiers(value: Scene): { scene: Scene; droppedModifiers: number } | null {
  const byId = new Map(value.nodes.map((node) => [node.id, node]))
  let droppedModifiers = 0
  const nodes = value.nodes.map((node) => {
    if (node.type !== 'mesh') return node
    const modifiers = (node as unknown as MeshSceneNodeV3).modifiers
    if (!modifiers || modifiers.length === 0) return node
    const next = modifiers.filter(
      (modifier) =>
        (modifier.type !== 'boolean' && modifier.type !== 'clip') ||
        byId.get(modifier.operandNodeId)?.type === 'mesh',
    )
    if (next.length === modifiers.length) return node
    droppedModifiers += modifiers.length - next.length
    if (next.length === 0) {
      const copy = { ...node }
      delete (copy as { modifiers?: unknown }).modifiers
      return copy
    }
    return { ...node, modifiers: next } as unknown as SceneNode
  })
  if (droppedModifiers === 0) return null
  return { scene: { ...value, nodes }, droppedModifiers }
}

function formatSceneIssues(issues: readonly { path: PropertyKey[]; message: string }[]): string[] {
  return issues
    .slice(0, 5)
    .map((issue) => `${issue.path.map(String).join('.') || '(root)'}: ${issue.message}`)
}

/**
 * 本地草稿按 v2 底稿存储；含 v3 增量几何时先合成 v3，
 * 否则 normalizeScene 会按 v2 内置几何校验失败并整体回落到默认场景。
 *
 * 无法合成 v3 的草稿返回 null，由调用方丢弃草稿并继续使用服务端场景，
 * 不再落到 v2 normalize（那会再次失败并回退成仅含相机的默认场景）。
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

    const repairedWalls = repairDraftWalls(value)
    const repairedModifiers = pruneDraftModifiers(repairedWalls?.scene ?? value)
    const repairedAnimation = pruneDraftAnimation(
      repairedModifiers?.scene ?? repairedWalls?.scene ?? value,
    )
    if (repairedWalls || repairedModifiers || repairedAnimation) {
      const candidate =
        repairedAnimation?.scene ?? repairedModifiers?.scene ?? repairedWalls?.scene ?? value
      const retry = composeSceneV3(candidate, presentation, limits)
      if (retry.success) {
        if (repairedWalls) {
          console.warn('[snap3d-web] local draft wall openings repaired', {
            walls: repairedWalls.repairedWalls,
            droppedOpenings: repairedWalls.droppedOpenings,
          })
        }
        if (repairedModifiers) {
          console.warn('[snap3d-web] local draft modifiers pruned', {
            modifiers: repairedModifiers.droppedModifiers,
          })
        }
        if (repairedAnimation) {
          console.warn('[snap3d-web] local draft animation pruned', {
            tracks: repairedAnimation.droppedTracks,
            cameraCuts: repairedAnimation.droppedCameraCuts,
          })
        }
        return normalizeSceneForRuntime(retry.data, fallback)
      }
    }

    console.warn('[snap3d-web] local draft compose failed', formatSceneIssues(composed.issues))
    return null
  }
  return normalizeSceneForRuntime(value, fallback)
}
