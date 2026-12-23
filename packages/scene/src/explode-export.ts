import * as THREE from 'three'

import { createAnimationClip, type AnimationClipBuildResult } from './animation'
import { visibleNodeIds } from './collections'
import { evaluateExplodeOffsets, explodeOffsetToChildLocal, type ExplodeChildBox } from './explode'
import { collectBooleanOperandIds } from './modifiers'
import type { Scene, SceneNode } from './schema'
import {
  ANIMATION_LIMITS,
  readExplodeConfig,
  type ExplodeConfig,
  type SceneAnimation,
  type SceneAnimationTrack,
  type SceneKeyframe,
  type SceneV3,
} from './schema-v3'

/**
 * M3：拆解导出（GLB/glTF 动画、静态拆解态、视频逐帧）。
 *
 * 包围盒测量与运行时 `ExplodeScope` 保持同一口径：只看直接子件子树的基础
 * transform 与已构建几何，不读取关键帧/动效等运行中变换；位移统一交给
 * `evaluateExplodeOffsets`，保证编辑器预览、分享页、导出三端一致。
 */

const EPSILON = 1e-6

export interface ExplodeExportContainer {
  containerId: string
  config: ExplodeConfig
  /** 直接子件在容器局部空间的包围盒，顺序与场景节点顺序一致。 */
  boxes: ExplodeChildBox[]
}

export interface ExplodeExportSummary {
  containers: number
  tracks: number
  keyframes: number
}

function composeNodeMatrix(node: SceneNode): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3().fromArray(node.transform.position),
    new THREE.Quaternion().fromArray(node.transform.rotation),
    new THREE.Vector3().fromArray(node.transform.scale),
  )
}

function collectObjectGeometryBoxes(
  objects: ReadonlyMap<string, THREE.Object3D>,
): Map<string, THREE.Box3> {
  const boxes = new Map<string, THREE.Box3>()
  for (const [nodeId, object] of objects) {
    const mesh = object as THREE.Mesh
    if (!mesh.isMesh) continue
    const geometry = mesh.geometry
    if (!geometry) continue
    geometry.computeBoundingBox()
    const box = geometry.boundingBox
    if (!box || box.isEmpty()) continue
    boxes.set(nodeId, box.clone())
  }
  return boxes
}

/** 测量场景中所有拆解容器及其直接子件包围盒（导出用）。 */
export function measureExplodeContainers(
  scene: Scene,
  objects: ReadonlyMap<string, THREE.Object3D>,
): ExplodeExportContainer[] {
  const visible = visibleNodeIds(scene)
  const booleanOperands = collectBooleanOperandIds(scene as unknown as SceneV3)
  const geometryBoxes = collectObjectGeometryBoxes(objects)

  const childrenByParent = new Map<string, SceneNode[]>()
  for (const node of scene.nodes) {
    if (node.parentId === null) continue
    const list = childrenByParent.get(node.parentId)
    if (list) list.push(node)
    else childrenByParent.set(node.parentId, [node])
  }

  const containers: ExplodeExportContainer[] = []

  for (const container of scene.nodes) {
    const config = readExplodeConfig(container)
    if (!config) continue
    // 仅导出选中节点时，容器本身不在导出集合里就不处理它的子树。
    if (!objects.has(container.id)) continue

    const boxes: ExplodeChildBox[] = []

    const measureSubtree = (
      node: SceneNode,
      relative: THREE.Matrix4,
      target: { box: THREE.Box3 | null },
    ) => {
      if (!visible.has(node.id) || booleanOperands.has(node.id)) return
      if (!objects.has(node.id)) return
      if (node.type === 'mesh') {
        const localBox = geometryBoxes.get(node.id)
        if (localBox) {
          const transformed = localBox.clone().applyMatrix4(relative)
          if (target.box) target.box.union(transformed)
          else target.box = transformed
        }
      }
      for (const child of childrenByParent.get(node.id) ?? []) {
        if (child.type !== 'group' && child.type !== 'mesh') continue
        measureSubtree(child, relative.clone().multiply(composeNodeMatrix(child)), target)
      }
    }

    for (const child of childrenByParent.get(container.id) ?? []) {
      if (child.type !== 'group' && child.type !== 'mesh') continue
      if (!visible.has(child.id) || booleanOperands.has(child.id)) continue
      if (!objects.has(child.id)) continue
      const target: { box: THREE.Box3 | null } = { box: null }
      measureSubtree(child, composeNodeMatrix(child), target)
      if (!target.box) continue
      boxes.push({
        id: child.id,
        min: [target.box.min.x, target.box.min.y, target.box.min.z],
        max: [target.box.max.x, target.box.max.y, target.box.max.z],
      })
    }

    if (boxes.length > 0) containers.push({ containerId: container.id, config, boxes })
  }

  return containers
}

function nodesById(scene: Scene): Map<string, SceneNode> {
  return new Map(scene.nodes.map((node) => [node.id, node]))
}

export interface ExplodePoseRuntime {
  active: boolean
  reset: () => void
  /**
   * 在对象当前 position 上叠加拆解偏移（动画轨道可能已先写入 position）。
   * 连续多帧应用前应先 `reset()` 恢复基础位置，避免累计漂移。
   */
  apply: (progress: number | ((config: ExplodeConfig) => number)) => number
}

/** 为静态导出与视频逐帧渲染创建可复用的拆解位姿运行时。 */
export function createExplodePoseRuntime(
  scene: Scene,
  objects: ReadonlyMap<string, THREE.Object3D>,
): ExplodePoseRuntime {
  const containers = measureExplodeContainers(scene, objects)
  const nodes = nodesById(scene)
  const affected: string[] = []
  const basePositions = new Map<string, [number, number, number]>()
  for (const container of containers) {
    for (const box of container.boxes) {
      if (basePositions.has(box.id)) continue
      const object = objects.get(box.id)
      if (!object) continue
      affected.push(box.id)
      basePositions.set(box.id, [object.position.x, object.position.y, object.position.z])
    }
  }

  return {
    active: containers.length > 0,
    reset() {
      for (const id of affected) {
        const object = objects.get(id)
        const base = basePositions.get(id)
        if (object && base) object.position.fromArray(base)
      }
    },
    apply(progress) {
      const resolve = typeof progress === 'function' ? progress : () => progress
      let moved = 0
      for (const container of containers) {
        const p = resolve(container.config)
        const offsets = evaluateExplodeOffsets(container.config, container.boxes, p)
        for (const box of container.boxes) {
          const offset = offsets.get(box.id)
          if (!offset) continue
          if (Math.abs(offset[0]) + Math.abs(offset[1]) + Math.abs(offset[2]) <= EPSILON) continue
          const object = objects.get(box.id)
          const node = nodes.get(box.id)
          if (!object || !node) continue
          const local = explodeOffsetToChildLocal(node, offset)
          object.position.x += local[0]
          object.position.y += local[1]
          object.position.z += local[2]
          moved += 1
        }
      }
      return moved
    },
  }
}

/** 把静态拆解姿态直接写入已构建的 three 对象（0=装配态，1=拆解态）。 */
export function applyExplodePose(
  scene: Scene,
  objects: ReadonlyMap<string, THREE.Object3D>,
  progress: number,
): number {
  const runtime = createExplodePoseRuntime(scene, objects)
  runtime.reset()
  return runtime.apply(progress)
}

/** 预估导出拆解动画的轨道/关键帧数量（用于预检与上限提示）。 */
export function summarizeExplodeExport(scene: Scene): ExplodeExportSummary {
  const visible = visibleNodeIds(scene)
  const booleanOperands = collectBooleanOperandIds(scene as unknown as SceneV3)
  const childrenByParent = new Map<string, SceneNode[]>()
  for (const node of scene.nodes) {
    if (node.parentId === null) continue
    const list = childrenByParent.get(node.parentId)
    if (list) list.push(node)
    else childrenByParent.set(node.parentId, [node])
  }

  let containers = 0
  let tracks = 0
  let keyframes = 0
  for (const container of scene.nodes) {
    const config = readExplodeConfig(container)
    if (!config) continue
    const children = (childrenByParent.get(container.id) ?? []).filter(
      (child) =>
        (child.type === 'group' || child.type === 'mesh') &&
        visible.has(child.id) &&
        !booleanOperands.has(child.id),
    )
    if (children.length < 2) continue
    containers += 1
    tracks += children.length
    // 无错峰：0s 与 duration 两个关键帧；有错峰：0/起始/结束/duration 最多四个。
    keyframes += children.length * (config.stagger > 0 ? 4 : 2)
  }
  return { containers, tracks, keyframes }
}

export interface ExplodeAnimationBuildResult {
  clip: THREE.AnimationClip | null
  trackCount: number
  keyframeCount: number
  exceeded: boolean
  missingObjectIds: string[]
}

/**
 * 为 GLB/glTF 生成拆解动画 clip：
 * 直接子件 position 轨道从基础位置线性过渡到拆解位置；有错峰时按
 * `evaluateExplodeOffsets` 的局部进度生成起始/结束关键帧。
 */
export function createExplodeAnimationClip(
  scene: Scene,
  objects: ReadonlyMap<string, THREE.Object3D>,
  options: { existingAnimation?: SceneAnimation | null } = {},
): ExplodeAnimationBuildResult {
  const empty: ExplodeAnimationBuildResult = {
    clip: null,
    trackCount: 0,
    keyframeCount: 0,
    exceeded: false,
    missingObjectIds: [],
  }
  const containers = measureExplodeContainers(scene, objects)
  if (containers.length === 0) return empty

  const nodes = nodesById(scene)
  const tracks: SceneAnimationTrack[] = []
  const missingObjectIds: string[] = []
  let maxDuration: number = ANIMATION_LIMITS.minDuration

  for (const container of containers) {
    if (container.boxes.length < 2) continue
    maxDuration = Math.max(maxDuration, container.config.duration)
    const fullOffsets = evaluateExplodeOffsets(container.config, container.boxes, 1)
    const duration = Math.max(ANIMATION_LIMITS.minDuration, container.config.duration)
    const stagger = container.config.stagger

    for (let index = 0; index < container.boxes.length; index += 1) {
      const box = container.boxes[index]!
      const offset = fullOffsets.get(box.id)
      if (!offset) continue
      if (Math.abs(offset[0]) + Math.abs(offset[1]) + Math.abs(offset[2]) <= EPSILON) continue
      const object = objects.get(box.id)
      if (!object) {
        missingObjectIds.push(box.id)
        continue
      }
      const node = nodes.get(box.id)
      if (!node) continue
      const local = explodeOffsetToChildLocal(node, offset)
      const base: [number, number, number] = [
        object.position.x,
        object.position.y,
        object.position.z,
      ]
      const exploded: [number, number, number] = [
        base[0] + local[0],
        base[1] + local[1],
        base[2] + local[2],
      ]

      const rank = container.boxes.length > 1 ? index / (container.boxes.length - 1) : 1
      const pStart = stagger > 0 ? (rank * stagger) / (1 + stagger) : 0
      const pEnd = stagger > 0 ? (rank * stagger + 1) / (1 + stagger) : 1
      const startTime = pStart * duration
      const endTime = pEnd * duration

      const keyframes: SceneKeyframe[] = []
      const push = (time: number, value: [number, number, number]) => {
        const previous = keyframes[keyframes.length - 1]
        if (previous && time <= previous.time + EPSILON) return
        keyframes.push({ time, value })
      }
      push(0, base)
      push(startTime, base)
      push(endTime, exploded)
      push(duration, exploded)

      tracks.push({ nodeId: box.id, property: 'position', keyframes })
    }
  }

  const tracking = options.existingAnimation
  const existingTracks = tracking?.tracks.length ?? 0
  const existingKeyframes =
    tracking?.tracks.reduce((total, track) => total + track.keyframes.length, 0) ?? 0
  const keyframeCount = tracks.reduce((total, track) => total + track.keyframes.length, 0)
  const exceeded =
    existingTracks + tracks.length > ANIMATION_LIMITS.maxTracks ||
    existingKeyframes + keyframeCount > ANIMATION_LIMITS.maxKeyframesTotal

  if (tracks.length === 0) return empty
  if (exceeded) {
    return {
      clip: null,
      trackCount: tracks.length,
      keyframeCount,
      exceeded: true,
      missingObjectIds,
    }
  }

  const animation: SceneAnimation = {
    duration: Math.min(ANIMATION_LIMITS.maxDuration, maxDuration),
    loop: false,
    tracks,
  }
  const built: AnimationClipBuildResult = createAnimationClip(animation, objects, {
    name: 'Snap3D Explode',
  })
  return {
    clip: built.clip,
    trackCount: tracks.length,
    keyframeCount,
    exceeded: false,
    missingObjectIds: [...missingObjectIds, ...built.missingObjectIds],
  }
}

/** 计算拆解动画在视频时间轴上的进度：0→1 线性播放，超过容器时长后保持拆解态。 */
export function explodeVideoProgress(config: ExplodeConfig, time: number): number {
  const duration = Math.max(ANIMATION_LIMITS.minDuration, config.duration)
  if (!Number.isFinite(time)) return 0
  return Math.min(1, Math.max(0, time / duration))
}
