import { z } from 'zod'

import { normalizeScene } from './defaults'
import { cloneScene, isRecord, readVersion } from './migrate'
import { parseSceneV3, type ParseSceneV3Result } from './migrate-v3'
import {
  RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
  type RenderProfilePostProcessing,
} from './render-profile'
import { SCENE_SCHEMA_VERSION, type Scene, type SceneValidationLimits } from './schema'
import {
  SCENE_SHADOW_TYPES,
  SCENE_V3_SCHEMA_VERSION,
  cameraBookmarkSchema,
  createDefaultPostProcessing,
  scenePostProcessingSchema,
  type CameraBookmark,
  type SceneShadowType,
  type SceneV3,
} from './schema-v3'

/**
 * Scene v3 展示层字段（V2.1.1）
 * ============================
 *
 * 编辑器内部仍以 v2 `Scene` 做编辑/撤销（避免把整个 store 改成 v3），
 * v3 专有字段在加载时抽取为 `SceneV3Presentation`，渲染、保存、分享、
 * 离屏封面统一消费这份结构：
 * - v3 读取：`normalizeSceneForRuntime` → v2 编辑底稿 + presentation；
 * - 保存：`composeSceneV3` 把底稿与 presentation 合回 v3，并走 `parseSceneV3`；
 * - v1/v2 读取：底稿走原有 `normalizeScene`，presentation 使用默认值；
 * - v3 → v2 只保留 `downgradeSceneV3` 兼容导出，不参与正常读写。
 */
export interface SceneV3Presentation {
  postProcessing: RenderProfilePostProcessing
  shadowType: SceneShadowType
  shadowRadius: number
  /** null 表示 v2 数据没有覆盖，渲染时跟随环境预设。 */
  environmentIntensity: number | null
  /** 材质 id → envMapIntensity；缺失按 1 处理。 */
  materialEnvMapIntensity: Record<string, number>
  /** 灯光节点 id → 半球地色；缺失按默认地色处理。 */
  hemisphereGroundColors: Record<string, string>
  bookmarks: CameraBookmark[]
}

export interface SceneRuntime {
  /** 编辑器/分享页可消费的 v2 底稿。 */
  scene: Scene
  /** v3 展示字段；v1/v2 为默认值。 */
  presentation: SceneV3Presentation
  /** 数据文件里的 schemaVersion（缺失按 1 计）。 */
  version: number
  /** 是否来自 v3 数据（v1/v2 迁移读取时为 false）。 */
  v3: boolean
}

export const DEFAULT_SCENE_V3_PRESENTATION: SceneV3Presentation = Object.freeze({
  postProcessing: createDefaultPostProcessing(),
  shadowType: 'pcfsoft',
  shadowRadius: 1,
  environmentIntensity: null,
  materialEnvMapIntensity: {},
  hemisphereGroundColors: {},
  bookmarks: [],
})

function clonePresentation(value: SceneV3Presentation): SceneV3Presentation {
  return {
    postProcessing: {
      ...value.postProcessing,
      effects: value.postProcessing.effects.map((effect) => ({ ...effect })),
    },
    shadowType: value.shadowType,
    shadowRadius: value.shadowRadius,
    environmentIntensity: value.environmentIntensity,
    materialEnvMapIntensity: { ...value.materialEnvMapIntensity },
    hemisphereGroundColors: { ...value.hemisphereGroundColors },
    bookmarks: value.bookmarks.map((bookmark) => ({
      ...bookmark,
      position: [...bookmark.position] as [number, number, number],
      target: [...bookmark.target] as [number, number, number],
    })),
  }
}

/**
 * 从 v3 场景（或已校验的原始对象）抽取展示字段。
 * 调用方应保证传入的是 v3；v2/缺字段时回退默认值，不抛错。
 */
export function readSceneV3Presentation(value: unknown): SceneV3Presentation {
  if (!isRecord(value)) return clonePresentation(DEFAULT_SCENE_V3_PRESENTATION)

  const rendering = isRecord(value.rendering) ? value.rendering : {}
  const shadows = isRecord(rendering.shadows) ? rendering.shadows : {}
  const postProcessing = scenePostProcessingSchema.safeParse(rendering.postProcessing)
  const environment = isRecord(value.environment) ? value.environment : {}
  const rawIntensity = environment.environmentIntensity
  const environmentIntensity =
    typeof rawIntensity === 'number' && Number.isFinite(rawIntensity)
      ? Math.min(4, Math.max(0, rawIntensity))
      : null

  const materialEnvMapIntensity: Record<string, number> = {}
  if (isRecord(value.materials)) {
    for (const [id, material] of Object.entries(value.materials)) {
      if (!isRecord(material)) continue
      const intensity = material.envMapIntensity
      if (typeof intensity !== 'number' || !Number.isFinite(intensity)) continue
      const clamped = Math.min(4, Math.max(0, intensity))
      if (Math.abs(clamped - 1) > 0.0001) materialEnvMapIntensity[id] = clamped
    }
  }

  const hemisphereGroundColors: Record<string, string> = {}
  if (Array.isArray(value.nodes)) {
    for (const node of value.nodes) {
      if (!isRecord(node) || node.type !== 'light' || !isRecord(node.light)) continue
      if (node.light.kind !== 'hemisphere') continue
      const groundColor = node.light.groundColor
      if (typeof node.id === 'string' && typeof groundColor === 'string') {
        hemisphereGroundColors[node.id] = groundColor
      }
    }
  }

  const rawBookmarks = isRecord(value.editor) ? value.editor.bookmarks : undefined
  const bookmarks = Array.isArray(rawBookmarks)
    ? z.array(cameraBookmarkSchema).max(20).safeParse(rawBookmarks.slice(0, 20))
    : null

  const radius = shadows.radius
  const shadowType = SCENE_SHADOW_TYPES.includes(shadows.type as SceneShadowType)
    ? (shadows.type as SceneShadowType)
    : 'pcfsoft'

  return {
    postProcessing: postProcessing.success
      ? (postProcessing.data as RenderProfilePostProcessing)
      : createDefaultPostProcessing(),
    shadowType,
    shadowRadius:
      typeof radius === 'number' && Number.isFinite(radius) ? Math.min(50, Math.max(0, radius)) : 1,
    environmentIntensity,
    materialEnvMapIntensity,
    hemisphereGroundColors,
    bookmarks: bookmarks?.success ? bookmarks.data : [],
  }
}

/** 把 v3 校验结果移除专有字段，得到编辑器使用的 v2 底稿。 */
function toEditorBase(value: SceneV3): Scene {
  const base = cloneScene(value as unknown as Record<string, unknown>)
  base.schemaVersion = SCENE_SCHEMA_VERSION

  if (isRecord(base.rendering)) {
    const rendering = base.rendering
    delete rendering.postProcessing
    if (isRecord(rendering.shadows)) {
      delete rendering.shadows.type
      delete rendering.shadows.radius
    }
  }
  if (isRecord(base.environment)) delete base.environment.environmentIntensity
  if (isRecord(base.materials)) {
    for (const material of Object.values(base.materials)) {
      if (isRecord(material)) delete material.envMapIntensity
    }
  }
  if (Array.isArray(base.nodes)) {
    for (const node of base.nodes) {
      if (isRecord(node) && node.type === 'light' && isRecord(node.light)) {
        delete node.light.groundColor
      }
    }
  }
  if (isRecord(base.editor)) delete base.editor.bookmarks

  // v3 校验已保证公共字段完整；几何的 procedural/model 分支由后续渲染能力处理，
  // 这里原样保留，不经过 v2 Zod（那会把未来几何直接判为非法）。
  return base as unknown as Scene
}

/**
 * 读取侧不做项目类型预算校验：节点/阴影灯/体积上限只在保存、发布时按类型配置执行。
 * 否则调低上限（或历史上限较低时写入的数据）会让已有项目和分享页直接打不开。
 * ID、父子关系、材质引用等结构校验仍然保留。
 */
const READ_SCENE_LIMITS: SceneValidationLimits = {
  maxNodes: Number.MAX_SAFE_INTEGER,
  maxShadowLights: Number.MAX_SAFE_INTEGER,
  maxBytes: Number.MAX_SAFE_INTEGER,
}

/**
 * 读取任意版本场景：
 * - v3：`parseSceneV3` 严格校验，返回 v2 底稿 + 展示字段；
 * - v1/v2/缺失版本：走原有 `normalizeScene`，展示字段为默认值；
 * - v3 但结构非法：抛错，避免像旧 normalize 那样静默丢字段。
 */
export function normalizeSceneForRuntime(input: unknown, fallback?: Scene): SceneRuntime {
  const version = isRecord(input)
    ? readVersion(input)
    : ({ ok: false, message: '场景不是对象' } as const)
  const detected = version.ok ? version.version : 1

  if (detected === SCENE_V3_SCHEMA_VERSION) {
    const parsed = parseSceneV3(input, READ_SCENE_LIMITS)
    if (parsed.success === false) {
      throw new Error(`场景 v3 校验失败：${parsed.issues[0]?.message ?? '未知错误'}`)
    }
    return {
      scene: toEditorBase(parsed.data),
      presentation: readSceneV3Presentation(parsed.data),
      version: SCENE_V3_SCHEMA_VERSION,
      v3: true,
    }
  }

  return {
    scene: normalizeScene(input, fallback),
    presentation: clonePresentation(DEFAULT_SCENE_V3_PRESENTATION),
    version: detected,
    v3: false,
  }
}

/**
 * 把 v2 编辑底稿与展示字段合成为 v3 场景，并立即做严格校验。
 * 保存链路必须使用这里的 success 分支数据，禁止直接拼 JSON。
 */
export function composeSceneV3(
  scene: Scene,
  presentation: SceneV3Presentation,
  limits: SceneValidationLimits = {},
): ParseSceneV3Result {
  const candidate = cloneScene(scene as unknown as Record<string, unknown>)
  candidate.schemaVersion = SCENE_V3_SCHEMA_VERSION

  const rendering = isRecord(candidate.rendering) ? candidate.rendering : {}
  const shadows = isRecord(rendering.shadows) ? rendering.shadows : {}
  candidate.rendering = {
    ...rendering,
    shadows: {
      ...shadows,
      type: presentation.shadowType,
      radius: presentation.shadowRadius,
    },
    postProcessing: presentation.postProcessing,
  }

  const environment = isRecord(candidate.environment) ? candidate.environment : {}
  candidate.environment = {
    ...environment,
    environmentIntensity: presentation.environmentIntensity ?? 1,
  }

  if (isRecord(candidate.materials)) {
    const materials: Record<string, unknown> = {}
    for (const [id, material] of Object.entries(candidate.materials)) {
      materials[id] = isRecord(material)
        ? {
            ...material,
            envMapIntensity: presentation.materialEnvMapIntensity[id] ?? 1,
          }
        : material
    }
    candidate.materials = materials
  }

  if (Array.isArray(candidate.nodes)) {
    candidate.nodes = candidate.nodes.map((node) => {
      if (!isRecord(node) || node.type !== 'light' || !isRecord(node.light)) return node
      if (node.light.kind !== 'hemisphere') return node
      return {
        ...node,
        light: {
          ...node.light,
          groundColor:
            presentation.hemisphereGroundColors[node.id as string] ??
            RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
        },
      }
    })
  }

  const editor = isRecord(candidate.editor) ? candidate.editor : {}
  candidate.editor = { ...editor, bookmarks: presentation.bookmarks }

  return parseSceneV3(candidate, limits)
}

export interface SceneV3RenderOverrides {
  postProcessing: RenderProfilePostProcessing
  shadows: { type: SceneShadowType; radius: number }
  hemisphereGroundColors: Record<string, string>
  environmentIntensity?: number
}

/**
 * 供分享页 / 离屏封面复用的 RenderProfile 覆盖项。
 * 只包含 v3 中会影响渲染的字段，书签不参与渲染。
 */
export function sceneV3RenderOverrides(presentation: SceneV3Presentation): SceneV3RenderOverrides {
  return {
    postProcessing: presentation.postProcessing,
    shadows: { type: presentation.shadowType, radius: presentation.shadowRadius },
    hemisphereGroundColors: presentation.hemisphereGroundColors,
    ...(presentation.environmentIntensity !== null
      ? { environmentIntensity: presentation.environmentIntensity }
      : {}),
  }
}
