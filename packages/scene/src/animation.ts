import * as THREE from 'three'

import type { Scene, SceneNode } from './schema'
import {
  ANIMATION_LIMITS,
  ANIMATION_PROPERTY_COMPONENTS,
  type AnimationProperty,
  type KeyframeEasing,
  type SceneAnimation,
  type SceneAnimationTrack,
  type SceneCameraCut,
} from './schema-v3'

/**
 * M5：关键帧动画运行时与导出。
 *
 * 求值只做纯数学：输入动画与时间，输出节点属性采样值。编辑器、分享页、
 * MP4 离屏渲染必须共用这里的采样，避免三端插值差异。GLB 导出额外使用
 * `createAnimationClip` 生成 three 的 AnimationClip，交给 GLTFExporter。
 */

const DEFAULT_DURATION = 5

export type AnimationLoopMode = 'loop' | 'once'

export interface NodeAnimationSample {
  position?: [number, number, number]
  /** 四元数 [x, y, z, w]。 */
  rotation?: [number, number, number, number]
  scale?: [number, number, number]
  /** sRGB 0–1 三通道。 */
  color?: [number, number, number]
  opacity?: number
}

export type SceneAnimationSamples = Map<string, NodeAnimationSample>

export interface AnimationTrackRef {
  trackIndex: number
  track: SceneAnimationTrack
}

export function createSceneAnimation(duration = DEFAULT_DURATION): SceneAnimation {
  return { duration, loop: true, tracks: [] }
}

export function animationDuration(animation: SceneAnimation): number {
  return Math.max(ANIMATION_LIMITS.minDuration, animation.duration)
}

/** 把播放头时间折算到 [0, duration)；不循环时夹取到区间。 */
export function wrapAnimationTime(time: number, duration: number, loop: boolean = true): number {
  if (!Number.isFinite(time)) return 0
  const safeDuration = Math.max(ANIMATION_LIMITS.minDuration, duration)
  if (!loop) return Math.min(safeDuration, Math.max(0, time))
  const wrapped = time % safeDuration
  return wrapped < 0 ? wrapped + safeDuration : wrapped
}

function applyEasing(easing: KeyframeEasing | undefined, t: number): number {
  switch (easing) {
    case 'easeIn':
      return t * t
    case 'easeOut':
      return 1 - (1 - t) * (1 - t)
    case 'easeInOut':
      return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t)
    case 'linear':
    default:
      return t
  }
}

function slerpQuaternion(
  a: readonly number[],
  b: readonly number[],
  t: number,
): [number, number, number, number] {
  const qa = new THREE.Quaternion(a[0], a[1], a[2], a[3] ?? 1)
  const qb = new THREE.Quaternion(b[0], b[1], b[2], b[3] ?? 1)
  const result = new THREE.Quaternion().slerpQuaternions(qa, qb, t)
  return [result.x, result.y, result.z, result.w]
}

function lerpValue(a: readonly number[], b: readonly number[], t: number): number[] {
  return a.map((value, index) => value + ((b[index] ?? value) - value) * t)
}

/**
 * 求一条轨道在指定时间的值；时间已按 loop 折算。
 * 首帧之前保持首帧、末帧之后保持末帧（循环由调用方按 duration 回绕）。
 */
export function sampleAnimationTrack(
  track: SceneAnimationTrack,
  time: number,
  duration: number,
  loop: boolean = true,
): number[] {
  const keyframes = track.keyframes
  if (keyframes.length === 0) return []
  const localTime = wrapAnimationTime(time, duration, loop)
  const first = keyframes[0]!
  const last = keyframes[keyframes.length - 1]!
  if (localTime <= first.time) return [...first.value]
  if (localTime >= last.time) return [...last.value]

  let index = 0
  for (let cursor = 1; cursor < keyframes.length; cursor += 1) {
    if (keyframes[cursor]!.time > localTime) break
    index = cursor
  }
  const from = keyframes[index]!
  const to = keyframes[index + 1] ?? last
  const span = to.time - from.time
  const raw = span <= 0 ? 1 : (localTime - from.time) / span
  const eased = applyEasing(to.easing ?? 'linear', raw)
  if (track.property === 'rotation') return slerpQuaternion(from.value, to.value, eased)
  return lerpValue(from.value, to.value, eased)
}

function assignSample(
  samples: SceneAnimationSamples,
  nodeId: string,
  property: AnimationProperty,
  value: number[],
): void {
  const entry = samples.get(nodeId) ?? {}
  switch (property) {
    case 'position':
      entry.position = [value[0] ?? 0, value[1] ?? 0, value[2] ?? 0]
      break
    case 'rotation':
      entry.rotation = [value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? 1]
      break
    case 'scale':
      entry.scale = [value[0] ?? 1, value[1] ?? 1, value[2] ?? 1]
      break
    case 'material.color':
      entry.color = [value[0] ?? 1, value[1] ?? 1, value[2] ?? 1]
      break
    case 'material.opacity':
      entry.opacity = Math.min(1, Math.max(0, value[0] ?? 1))
      break
  }
  samples.set(nodeId, entry)
}

/** 采样整条动画；返回只包含有轨道的节点。 */
export function sampleSceneAnimation(
  animation: SceneAnimation,
  time: number,
  loop: boolean = animation.loop,
): SceneAnimationSamples {
  const samples: SceneAnimationSamples = new Map()
  const duration = animationDuration(animation)
  for (const track of animation.tracks) {
    const value = sampleAnimationTrack(track, time, duration, loop)
    if (value.length > 0) assignSample(samples, track.nodeId, track.property, value)
  }
  return samples
}

/** 当前时间应使用的相机；首个切换点之前返回 null（沿用场景活动相机）。 */
export function cameraCutAt(animation: SceneAnimation, time: number): string | null {
  const cuts = animation.cameraCuts ?? []
  const duration = animationDuration(animation)
  const local = wrapAnimationTime(time, duration, animation.loop)
  let active: string | null = null
  for (const cut of cuts) {
    if (cut.time > local) break
    active = cut.cameraId
  }
  return active
}

/** 该时刻是否恰好落在相机切换点上（用于分享页/导出避免重复切换）。 */
export function cameraCutAtExact(animation: SceneAnimation, time: number): SceneCameraCut | null {
  const cuts = animation.cameraCuts ?? []
  const epsilon = 1e-4
  return cuts.find((cut) => Math.abs(cut.time - time) < epsilon) ?? null
}

export function collectAnimatedNodeIds(animation: SceneAnimation | undefined): Set<string> {
  const ids = new Set<string>()
  for (const track of animation?.tracks ?? []) ids.add(track.nodeId)
  return ids
}

/** 材质动画引用的材质 id；分享页需要把对应网格退出静态合批。 */
export function animatedMaterialIds(
  scene: Scene,
  animation: SceneAnimation | undefined,
): Set<string> {
  const ids = new Set<string>()
  if (!animation) return ids
  const byId = new Map(scene.nodes.map((node) => [node.id, node]))
  for (const track of animation.tracks) {
    if (!track.property.startsWith('material.')) continue
    const node = byId.get(track.nodeId)
    if (node?.type === 'mesh' && node.materialId) ids.add(node.materialId)
  }
  return ids
}

/**
 * 关键帧影响到的网格：动画节点本身及其全部后代。
 * 分享页静态合批与编辑器自动实例化必须排除这些网格，否则动画会被合批吞掉。
 */
export function collectAnimatedMeshIds(
  nodes: readonly SceneNode[],
  animation: SceneAnimation | undefined,
): Set<string> {
  const result = new Set<string>()
  const animated = collectAnimatedNodeIds(animation)
  if (animated.size === 0) return result

  const children = new Map<string, SceneNode[]>()
  for (const node of nodes) {
    if (!node.parentId) continue
    const list = children.get(node.parentId) ?? []
    list.push(node)
    children.set(node.parentId, list)
  }

  const visit = (node: SceneNode) => {
    if (node.type === 'mesh') result.add(node.id)
    for (const child of children.get(node.id) ?? []) visit(child)
  }

  for (const node of nodes) {
    if (animated.has(node.id)) visit(node)
  }
  return result
}

/** 同一节点既挂 motion 预设又有 keyframe 时，keyframe 优先并提示。 */
export function findAnimationMotionConflicts(
  nodes: readonly SceneNode[],
  animation: SceneAnimation | undefined,
): string[] {
  const animated = collectAnimatedNodeIds(animation)
  if (animated.size === 0) return []
  return nodes
    .filter((node) => animated.has(node.id) && 'motion' in node && node.motion !== undefined)
    .map((node) => node.id)
}

/** 返回动画轨道按节点分组后的结果，供时间轴渲染。 */
export function groupAnimationTracks(
  animation: SceneAnimation | undefined,
): Map<string, AnimationTrackRef[]> {
  const grouped = new Map<string, AnimationTrackRef[]>()
  animation?.tracks.forEach((track, trackIndex) => {
    const list = grouped.get(track.nodeId) ?? []
    list.push({ track, trackIndex })
    grouped.set(track.nodeId, list)
  })
  return grouped
}

export interface AnimationClipBuildResult {
  clip: THREE.AnimationClip | null
  /** 未能导出到 glTF 的材质通道数量。 */
  materialTrackCount: number
  missingObjectIds: string[]
}

function toTrackTimes(track: SceneAnimationTrack): number[] {
  return track.keyframes.map((keyframe) => keyframe.time)
}

function flattenKeyframes(track: SceneAnimationTrack): number[] {
  return track.keyframes.flatMap((keyframe) => keyframe.value)
}

/**
 * 生成 three 的 AnimationClip（按对象 uuid 绑定），供 GLTFExporter 或 AnimationMixer 使用。
 * 材质通道不在 glTF 核心支持范围内，计数后由导出预检提示。
 */
export interface CreateAnimationClipOptions {
  name?: string
}

export function createAnimationClip(
  animation: SceneAnimation,
  objects: ReadonlyMap<string, THREE.Object3D>,
  options: CreateAnimationClipOptions = {},
): AnimationClipBuildResult {
  const tracks: THREE.KeyframeTrack[] = []
  const missingObjectIds: string[] = []
  let materialTrackCount = 0

  for (const track of animation.tracks) {
    const object = objects.get(track.nodeId)
    if (!object) {
      missingObjectIds.push(track.nodeId)
      continue
    }
    if (track.property.startsWith('material.')) {
      materialTrackCount += 1
      continue
    }
    const times = toTrackTimes(track)
    const values = flattenKeyframes(track)
    const name = `${object.uuid}.${track.property === 'rotation' ? 'quaternion' : track.property}`

    if (track.property === 'rotation') {
      tracks.push(new THREE.QuaternionKeyframeTrack(name, times, values))
    } else {
      tracks.push(new THREE.VectorKeyframeTrack(name, times, values))
    }
  }

  if (tracks.length === 0) {
    return { clip: null, materialTrackCount, missingObjectIds }
  }

  return {
    clip: new THREE.AnimationClip(options.name ?? 'Snap3D', animationDuration(animation), tracks),
    materialTrackCount,
    missingObjectIds,
  }
}

export interface CameraCutClipResult {
  clip: THREE.AnimationClip | null
  camera: THREE.PerspectiveCamera | null
  missingCameraIds: string[]
}

/**
 * 把 cameraCuts 烘焙成一个专用相机的位姿轨迹（离散插值）。
 * glTF 没有“切换活动相机”的标准表达，播放器会看到一条相机轨迹；
 * 分享页/MP4 仍按时间切换真实相机。
 */
export function createCameraCutClip(
  animation: SceneAnimation,
  objects: ReadonlyMap<string, THREE.Object3D>,
  cameraNodes: ReadonlyMap<string, Extract<SceneNode, { type: 'camera' }>>,
  options: { root?: THREE.Object3D } = {},
): CameraCutClipResult {
  const cuts = animation.cameraCuts ?? []
  if (cuts.length === 0) return { clip: null, camera: null, missingCameraIds: [] }

  const missingCameraIds: string[] = []
  const poses: Array<{ time: number; position: THREE.Vector3; quaternion: THREE.Quaternion }> = []

  // 导出时相机被挂到导出根 group 下，轨道必须是相对该根的局部变换，
  // 否则 unitScale（打印单位缩放）会把相机位姿再缩放一次。
  const root = options.root
  const rootInverse = new THREE.Matrix4()
  const rootQuaternion = new THREE.Quaternion()
  if (root) {
    root.updateWorldMatrix(true, false)
    rootInverse.copy(root.matrixWorld).invert()
    root.getWorldQuaternion(rootQuaternion)
  }

  for (const cut of cuts) {
    const cameraNode = cameraNodes.get(cut.cameraId)
    const object = objects.get(cut.cameraId)
    if (!cameraNode || !object) {
      missingCameraIds.push(cut.cameraId)
      continue
    }
    const position = new THREE.Vector3()
    const quaternion = new THREE.Quaternion()
    object.updateWorldMatrix(true, false)
    object.getWorldPosition(position)
    object.getWorldQuaternion(quaternion)
    if (root) {
      position.applyMatrix4(rootInverse)
      quaternion.premultiply(rootQuaternion.clone().invert())
    }
    poses.push({ time: cut.time, position, quaternion })
  }

  if (poses.length === 0) return { clip: null, camera: null, missingCameraIds }

  const firstCamera = cameraNodes.get(cuts.find((cut) => objects.has(cut.cameraId))?.cameraId ?? '')
  const fov = firstCamera?.camera.kind === 'perspective' ? firstCamera.camera.fov : 50
  const far = firstCamera?.camera.far ?? 200
  const near = firstCamera?.camera.near ?? 0.1
  const camera = new THREE.PerspectiveCamera(fov, 1, near, far)
  camera.name = 'Snap3D Camera Sequence'

  const times: number[] = []
  const positions: number[] = []
  const quaternions: number[] = []
  const pushPose = (time: number, position: THREE.Vector3, quaternion: THREE.Quaternion) => {
    if (times.length > 0 && time <= times[times.length - 1]!) return
    times.push(time)
    positions.push(position.x, position.y, position.z)
    quaternions.push(quaternion.x, quaternion.y, quaternion.z, quaternion.w)
  }

  const firstPose = poses[0]!
  if (firstPose.time > 0) pushPose(0, firstPose.position, firstPose.quaternion)
  for (const pose of poses) pushPose(pose.time, pose.position, pose.quaternion)

  // 末尾补一个保持帧，避免播放器在最后一段回落到首帧。
  const duration = animationDuration(animation)
  const lastPose = poses[poses.length - 1]!
  if (duration > times[times.length - 1]!) {
    pushPose(duration, lastPose.position, lastPose.quaternion)
  }

  const positionTrack = new THREE.VectorKeyframeTrack(`${camera.uuid}.position`, times, positions)
  const quaternionTrack = new THREE.QuaternionKeyframeTrack(
    `${camera.uuid}.quaternion`,
    times,
    quaternions,
  )
  positionTrack.setInterpolation(THREE.InterpolateDiscrete)
  quaternionTrack.setInterpolation(THREE.InterpolateDiscrete)

  return {
    clip: new THREE.AnimationClip('Snap3D Camera Cuts', duration, [positionTrack, quaternionTrack]),
    camera,
    missingCameraIds,
  }
}

/** 导出预检：动画中无法进入 glTF 的部分。 */
export interface AnimationExportSummary {
  transformTracks: number
  materialTracks: number
  cameraCuts: number
}

export function summarizeAnimationExport(
  animation: SceneAnimation | undefined,
): AnimationExportSummary {
  if (!animation) return { transformTracks: 0, materialTracks: 0, cameraCuts: 0 }
  let transformTracks = 0
  let materialTracks = 0
  for (const track of animation.tracks) {
    if (track.property.startsWith('material.')) materialTracks += 1
    else transformTracks += 1
  }
  return { transformTracks, materialTracks, cameraCuts: animation.cameraCuts?.length ?? 0 }
}

/** 时间轴吸附：默认 1/30 秒一帧；关闭吸附时返回原时间。 */
export const ANIMATION_FRAME_RATE = 30

export function snapAnimationTime(time: number, enabled: boolean): number {
  if (!enabled) return Math.max(0, time)
  const frame = Math.round(time * ANIMATION_FRAME_RATE) / ANIMATION_FRAME_RATE
  return Math.max(0, frame)
}

/** 供时间轴展示：把秒格式化为 “0:05.20”。 */
export function formatAnimationTime(seconds: number): string {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  const minutes = Math.floor(safe / 60)
  const rest = safe - minutes * 60
  return `${minutes}:${rest.toFixed(2).padStart(5, '0')}`
}

/** 轨道默认 easing；创建关键帧时统一用 linear，保持可预测。 */
export function defaultKeyframeEasing(): KeyframeEasing {
  return 'linear'
}

export function animationComponentCount(property: AnimationProperty): number {
  return ANIMATION_PROPERTY_COMPONENTS[property]
}

function hexToSrgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '')
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((char) => char + char)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6)
  const value = Number.parseInt(full, 16)
  if (!Number.isFinite(value)) return [1, 1, 1]
  return [((value >> 16) & 0xff) / 255, ((value >> 8) & 0xff) / 255, (value & 0xff) / 255]
}

/**
 * 当前属性值（添加关键帧时的初始值）：变换取节点基础 transform，
 * 材质取绑定的 SceneMaterial。材质通道缺少材质时返回 null。
 */
export function animationValueFromNode(
  node: SceneNode,
  property: AnimationProperty,
  material?: { baseColor?: string; opacity?: number } | null,
): number[] | null {
  switch (property) {
    case 'position':
      return [...node.transform.position]
    case 'rotation':
      return [...node.transform.rotation]
    case 'scale':
      return [...node.transform.scale]
    case 'material.color':
      return material?.baseColor ? hexToSrgb(material.baseColor) : null
    case 'material.opacity':
      return [typeof material?.opacity === 'number' ? material.opacity : 1]
    default:
      return null
  }
}

/** 把 sRGB 0–1 写回 three 材质；保留材质自身色彩空间换算。 */
export function applyColorToMaterial(
  material: THREE.MeshStandardMaterial | THREE.Material,
  color: readonly number[],
): void {
  const target = material as THREE.MeshStandardMaterial
  if (!target.color) return
  target.color.setRGB(color[0] ?? 1, color[1] ?? 1, color[2] ?? 1, THREE.SRGBColorSpace)
  if (target.opacity < 1 || (color[3] ?? 1) < 1) target.transparent = true
  target.needsUpdate = true
}
