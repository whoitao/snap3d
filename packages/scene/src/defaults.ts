import { DEFAULT_MATERIAL_PARAMS, TONE_MAPPINGS, textureTransformsSchema } from '@snap3d/shared'

import { migrateScene } from './migrate'
import {
  SCENE_RENDERING_VERSION,
  SCENE_SCHEMA_VERSION,
  createDefaultSceneRendering,
  sceneSchema,
  type CameraSceneNode,
  type Scene,
  type SceneBackground,
  type SceneMaterial,
  type SceneNode,
  type SceneRendering,
  type SceneTransform,
  type ShadowMapSize,
} from './schema'

const ID_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
const DEFAULT_MATERIAL_ID = 'mat_default0000'
const DEFAULT_CAMERA_ID = 'cam_main0000000'

function randomIds(count: number): string {
  const bytes = new Uint8Array(count)

  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < count; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256)
    }
  }

  return Array.from(bytes, (byte) => ID_ALPHABET[byte % ID_ALPHABET.length]).join('')
}

/** 生成符合 Scene Schema v1 约定前缀与长度的 ID。 */
export function createSceneId(prefix: 'n' | 'mat' | 'cam'): string {
  return `${prefix}_${randomIds(12)}`
}

export interface DefaultCameraInput {
  position: [number, number, number]
  target: [number, number, number]
  fov: number
}

export interface CreateSceneOptions {
  projectType: string
  camera?: DefaultCameraInput
  environment?: Partial<Scene['environment']>
  appVersion?: string
  now?: Date
  materialId?: string
  cameraId?: string
  cameraNodeId?: string
}

const DEFAULT_CAMERA: DefaultCameraInput = {
  position: [2.4, 1.6, 3.2],
  target: [0, 0.9, 0],
  fov: 35,
}

export function createIdentityTransform(
  position: [number, number, number] = [0, 0, 0],
): SceneTransform {
  return {
    position,
    rotation: [0, 0, 0, 1],
    scale: [1, 1, 1],
  }
}

export function createDefaultMaterial(): SceneMaterial {
  return {
    name: '默认灰',
    sourceMaterialId: null,
    ...DEFAULT_MATERIAL_PARAMS,
  }
}

export function createCameraNode(
  id = DEFAULT_CAMERA_ID,
  camera: DefaultCameraInput = DEFAULT_CAMERA,
): CameraSceneNode {
  return {
    id,
    type: 'camera',
    name: '主相机',
    parentId: null,
    transform: createIdentityTransform(camera.position),
    camera: {
      kind: 'perspective',
      fov: camera.fov,
      near: 0.1,
      far: 200,
      target: camera.target,
    },
    visible: true,
    locked: false,
  }
}

/** 创建完整 Scene Schema v1 空场景；项目类型只影响默认相机与标识。 */
export function createDefaultScene(options: CreateSceneOptions): Scene {
  const now = (options.now ?? new Date()).toISOString()
  const cameraId = options.cameraId ?? DEFAULT_CAMERA_ID
  const cameraNodeId = options.cameraNodeId ?? DEFAULT_CAMERA_ID
  const materialId = options.materialId ?? DEFAULT_MATERIAL_ID

  return {
    schemaVersion: SCENE_SCHEMA_VERSION,
    meta: {
      appVersion: options.appVersion ?? '0.1.0',
      createdAt: now,
      updatedAt: now,
    },
    projectType: options.projectType,
    units: 'm',
    environment: {
      environmentId: options.environment?.environmentId ?? 'studio.soft',
      background: options.environment?.background ?? {
        type: 'color',
        color: '#0d1420',
        from: '#0d1420',
        to: '#1c2a3a',
      },
      exposure: options.environment?.exposure ?? 1,
      toneMapping: options.environment?.toneMapping ?? 'ACESFilmic',
    },
    materials: {
      [materialId]: createDefaultMaterial(),
    },
    nodes: [createCameraNode(cameraNodeId, options.camera ?? DEFAULT_CAMERA)],
    rendering: createDefaultSceneRendering(),
    editor: {
      activeCameraId: cameraId,
      activeTool: 'translate',
      space: 'world',
      grid: true,
      snap: { translate: 0.01, rotate: 15, scale: 0.1 },
    },
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function colorOr(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
}

/** 兼容旧版单色 background 字符串，统一归一为 { type, color, from, to }。 */
export function normalizeSceneBackground(
  value: unknown,
  fallback: SceneBackground,
): SceneBackground {
  if (typeof value === 'string') {
    const color = colorOr(value, fallback.color)
    return { type: 'color', color, from: color, to: color }
  }
  if (!isRecord(value)) return fallback

  const color = colorOr(value.color, fallback.color)
  const from = colorOr(value.from, color)
  const to = colorOr(value.to, color)
  return { type: value.type === 'gradient' ? 'gradient' : 'color', color, from, to }
}

function normalizeVec3(value: unknown): [number, number, number] {
  if (!Array.isArray(value) || value.length !== 3) return [0, 0, 0]
  return [finiteNumber(value[0], 0), finiteNumber(value[1], 0), finiteNumber(value[2], 0)]
}

function normalizeQuaternion(value: unknown): [number, number, number, number] {
  if (!Array.isArray(value) || value.length !== 4) return [0, 0, 0, 1]

  const raw = value.map((item) => finiteNumber(item, 0)) as [number, number, number, number]
  const length = Math.hypot(...raw)
  if (!Number.isFinite(length) || length < 1e-6) return [0, 0, 0, 1]

  return [raw[0] / length, raw[1] / length, raw[2] / length, raw[3] / length]
}

function normalizeTransform(value: unknown, fallback: SceneTransform): SceneTransform {
  if (!isRecord(value)) return fallback

  const scale = normalizeVec3(value.scale)

  return {
    position: normalizeVec3(value.position),
    rotation: normalizeQuaternion(value.rotation),
    scale: scale.every((item) => item > 0) ? scale : fallback.scale,
  }
}

function normalizeNode(value: unknown, fallback: Scene['nodes'][number]): SceneNode | null {
  if (!isRecord(value)) return null

  const type = value.type
  if (type !== 'group' && type !== 'mesh' && type !== 'light' && type !== 'camera') return null

  const id = typeof value.id === 'string' && value.id ? value.id : fallback.id
  const parentId = typeof value.parentId === 'string' && value.parentId ? value.parentId : null
  const base = {
    id,
    type,
    name: typeof value.name === 'string' && value.name.trim() ? value.name : '对象',
    parentId,
    transform: normalizeTransform(value.transform, fallback.transform),
    visible: typeof value.visible === 'boolean' ? value.visible : true,
    locked: typeof value.locked === 'boolean' ? value.locked : false,
  }

  if (type === 'group') return { ...base, type }

  if (type === 'mesh') {
    const geometry = isRecord(value.geometry) ? value.geometry : null
    if (!geometry) return null

    return {
      ...base,
      type,
      geometry: geometry as never,
      materialId: typeof value.materialId === 'string' ? value.materialId : null,
      castShadow: typeof value.castShadow === 'boolean' ? value.castShadow : true,
      receiveShadow: typeof value.receiveShadow === 'boolean' ? value.receiveShadow : true,
    }
  }

  if (type === 'light') {
    const light = isRecord(value.light) ? value.light : {}

    return {
      ...base,
      type,
      light: {
        kind:
          light.kind === 'ambient' ||
          light.kind === 'hemisphere' ||
          light.kind === 'point' ||
          light.kind === 'spot' ||
          light.kind === 'directional'
            ? light.kind
            : 'directional',
        color: typeof light.color === 'string' ? light.color : '#ffffff',
        intensity: finiteNumber(light.intensity, 1),
        target: normalizeVec3(light.target),
        castShadow: typeof light.castShadow === 'boolean' ? light.castShadow : false,
      },
    }
  }

  const camera = isRecord(value.camera) ? value.camera : {}

  return {
    ...base,
    id,
    type: 'camera',
    camera: {
      kind: camera.kind === 'orthographic' ? 'orthographic' : 'perspective',
      fov: finiteNumber(camera.fov, 35),
      near: finiteNumber(camera.near, 0.1),
      far: finiteNumber(camera.far, 200),
      target: normalizeVec3(camera.target),
      ...(typeof camera.zoom === 'number' ? { zoom: camera.zoom } : {}),
    },
  }
}

const VALID_SHADOW_MAP_SIZES: readonly number[] = [512, 1024, 2048, 4096]

function normalizeRendering(value: unknown): SceneRendering {
  const base = createDefaultSceneRendering()
  if (!isRecord(value)) return base

  const shadows = isRecord(value.shadows) ? value.shadows : {}
  const ground = isRecord(value.ground) ? value.ground : {}
  const mapSize = shadows.mapSize
  const size = finiteNumber(ground.size, base.ground.size)

  return {
    version: SCENE_RENDERING_VERSION,
    shadows: {
      enabled: typeof shadows.enabled === 'boolean' ? shadows.enabled : base.shadows.enabled,
      mapSize: VALID_SHADOW_MAP_SIZES.includes(mapSize as number)
        ? (mapSize as ShadowMapSize)
        : base.shadows.mapSize,
    },
    ground: {
      enabled: typeof ground.enabled === 'boolean' ? ground.enabled : base.ground.enabled,
      color: colorOr(ground.color, base.ground.color),
      size: size > 0 && size <= 10_000 ? size : base.ground.size,
    },
  }
}

/**
 * 读取旧数据 / 缺失字段时补齐默认值；无法修复时回退到完整默认场景。
 * 入口先做 v1 → v2 迁移，保证编辑器、分享页拿到的一律是当前版本。
 */
export function normalizeScene(input: unknown, fallback?: Scene): Scene {
  const base = fallback ?? createDefaultScene({ projectType: 'generic' })
  const migration = migrateScene(input)
  const value = migration.ok ? migration.scene : input
  const parsed = sceneSchema.safeParse(value)
  if (parsed.success) return parsed.data
  if (!isRecord(value)) return base

  const environment = isRecord(value.environment) ? value.environment : {}
  const meta = isRecord(value.meta) ? value.meta : {}
  const editor = isRecord(value.editor) ? value.editor : {}
  const snap = isRecord(editor.snap) ? editor.snap : {}

  const rawNodes = Array.isArray(value.nodes) ? value.nodes : []
  const nodes = rawNodes
    .map((node) => normalizeNode(node, base.nodes[0]!))
    .filter((node): node is SceneNode => node !== null)

  const cameraFallback = base.nodes.find((node) => node.type === 'camera')
  const hasCamera = nodes.some((node) => node.type === 'camera')
  if (!hasCamera && cameraFallback) nodes.push(cameraFallback)

  const activeCameraId =
    typeof editor.activeCameraId === 'string' ? editor.activeCameraId : (cameraFallback?.id ?? null)

  const materials = isRecord(value.materials) ? value.materials : {}
  const mergedMaterials: Record<string, SceneMaterial> = {}
  for (const materialId of Object.keys(base.materials)) {
    mergedMaterials[materialId] = base.materials[materialId]!
  }
  for (const [materialId, material] of Object.entries(materials)) {
    if (isRecord(material)) {
      // 逐通道变换是结构化字段：坏数据整块丢弃，避免未校验值产生 NaN 平铺。
      const textureTransforms = isRecord(material.textureTransforms)
        ? textureTransformsSchema.safeParse(material.textureTransforms)
        : null
      mergedMaterials[materialId] = {
        name: typeof material.name === 'string' ? material.name : '材质',
        sourceMaterialId:
          typeof material.sourceMaterialId === 'string' ? material.sourceMaterialId : null,
        baseColor: typeof material.baseColor === 'string' ? material.baseColor : '#c9ced6',
        metalness: finiteNumber(material.metalness, 0.1),
        roughness: finiteNumber(material.roughness, 0.6),
        opacity: finiteNumber(material.opacity, 1),
        emissive: typeof material.emissive === 'string' ? material.emissive : '#000000',
        emissiveIntensity: finiteNumber(material.emissiveIntensity, 0),
        map: typeof material.map === 'string' ? material.map : null,
        normalMap: typeof material.normalMap === 'string' ? material.normalMap : null,
        roughnessMap: typeof material.roughnessMap === 'string' ? material.roughnessMap : null,
        aoMap: typeof material.aoMap === 'string' ? material.aoMap : null,
        metalnessMap: typeof material.metalnessMap === 'string' ? material.metalnessMap : null,
        emissiveMap: typeof material.emissiveMap === 'string' ? material.emissiveMap : null,
        alphaMap: typeof material.alphaMap === 'string' ? material.alphaMap : null,
        mapRepeat:
          Array.isArray(material.mapRepeat) && material.mapRepeat.length === 2
            ? ([finiteNumber(material.mapRepeat[0], 1), finiteNumber(material.mapRepeat[1], 1)] as [
                number,
                number,
              ])
            : ([1, 1] as [number, number]),
        normalScale:
          Array.isArray(material.normalScale) && material.normalScale.length === 2
            ? ([
                finiteNumber(material.normalScale[0], 1),
                finiteNumber(material.normalScale[1], 1),
              ] as [number, number])
            : ([1, 1] as [number, number]),
        flatShading: material.flatShading === true,
        side: material.side === 'front' || material.side === 'back' ? material.side : 'double',
        alphaTest: finiteNumber(material.alphaTest, 0),
        textureTransforms: textureTransforms?.success ? textureTransforms.data : undefined,
      }
    }
  }

  const toneMapping = TONE_MAPPINGS.find((item) => item === environment.toneMapping)
  const activeTool = editor.activeTool
  const space = editor.space

  const candidate: Scene = {
    schemaVersion: SCENE_SCHEMA_VERSION,
    meta: {
      appVersion: typeof meta.appVersion === 'string' ? meta.appVersion : base.meta.appVersion,
      createdAt: typeof meta.createdAt === 'string' ? meta.createdAt : base.meta.createdAt,
      updatedAt: typeof meta.updatedAt === 'string' ? meta.updatedAt : base.meta.updatedAt,
    },
    projectType:
      typeof value.projectType === 'string' && value.projectType
        ? value.projectType
        : base.projectType,
    units: 'm',
    environment: {
      environmentId:
        typeof environment.environmentId === 'string' && environment.environmentId
          ? environment.environmentId
          : base.environment.environmentId,
      background: normalizeSceneBackground(environment.background, base.environment.background),
      exposure: finiteNumber(environment.exposure, base.environment.exposure),
      toneMapping: toneMapping ?? base.environment.toneMapping,
    },
    materials: mergedMaterials,
    nodes,
    rendering: normalizeRendering(value.rendering),
    editor: {
      activeCameraId,
      activeTool:
        activeTool === 'rotate' || activeTool === 'scale' || activeTool === 'translate'
          ? activeTool
          : 'translate',
      space: space === 'local' ? 'local' : 'world',
      grid: typeof editor.grid === 'boolean' ? editor.grid : true,
      snap: {
        translate: finiteNumber(snap.translate, 0.01),
        rotate: finiteNumber(snap.rotate, 15),
        scale: finiteNumber(snap.scale, 0.1),
      },
    },
  }

  const repaired = sceneSchema.safeParse(candidate)
  if (repaired.success) return repaired.data
  console.error('[snap3d-scene] scene repair failed', repaired.error.issues.slice(0, 5))
  return base
}
