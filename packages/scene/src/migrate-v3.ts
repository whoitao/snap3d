import {
  DEFAULT_SCENE_RENDERING_V3,
  SCENE_V3_SCHEMA_VERSION,
  createDefaultPostProcessing,
  createSceneV3Schema,
  type SceneV3,
} from './schema-v3'
import { RENDER_PROFILE_HEMISPHERE_GROUND_COLOR } from './render-profile'
import {
  SCENE_LEGACY_SCHEMA_VERSION,
  SCENE_SCHEMA_VERSION,
  type SceneValidationLimits,
} from './schema'
import { cloneScene, isRecord, readVersion } from './migrate'
import type { z } from 'zod'

/**
 * Scene v3 迁移与兼容导出（V2.1.0 · T0.2）
 * =======================================
 *
 * 原则：
 * - v2 → v3 只做加法，补 v3 默认字段；节点/材质/相机既有值原样保留；
 * - 幂等：v3 再迁移输出逐字节一致；
 * - v3 → v2 只用于“兼容导出”，一旦使用 v3 专有能力（曲面、model、
 *   启用的后处理、书签、非默认环境/材质强度、软阴影、非默认半球地色）
 *   就拒绝降级并列出字段，避免静默丢信息；
 * - v3 已是当前写入版本（V2.1.1 完成）：新保存/发布写 v3，v1/v2 读取时经
 *   本模块迁移；关闭 `SNAP3D_FEATURE_SCENE_V3` 只把新写入口径退回 v2，
 *   不改变已存在 v3 数据的可读性。
 */

export type SceneV3MigrationWarningCode = 'ASSUMED_V1' | 'V3_FIELDS_DROPPED'

export interface SceneV3MigrationWarning {
  code: SceneV3MigrationWarningCode
  message: string
  path?: string
}

export type SceneV3MigrationFailureReason = 'not_object' | 'invalid_version' | 'unsupported_version'

export interface SceneV3MigrationSuccess {
  ok: true
  /** v3 形状的场景（尚未经过 Zod 校验）。 */
  scene: Record<string, unknown>
  fromVersion: number
  toVersion: typeof SCENE_V3_SCHEMA_VERSION
  migrated: boolean
  warnings: SceneV3MigrationWarning[]
}

export interface SceneV3MigrationFailure {
  ok: false
  reason: SceneV3MigrationFailureReason
  message: string
}

export type SceneV3MigrationResult = SceneV3MigrationSuccess | SceneV3MigrationFailure

export interface SceneV3DowngradeBlocker {
  path: string
  feature: string
  message: string
}

export interface SceneV3DowngradeSuccess {
  ok: true
  /** v2 形状的场景（尚未经过 Zod 校验）。 */
  scene: Record<string, unknown>
  fromVersion: number
  toVersion: typeof SCENE_SCHEMA_VERSION
  downgraded: boolean
  warnings: SceneV3MigrationWarning[]
}

export interface SceneV3DowngradeFailure {
  ok: false
  reason: SceneV3MigrationFailureReason | 'v3_features_in_use'
  message: string
  blockers: SceneV3DowngradeBlocker[]
}

export type SceneV3DowngradeResult = SceneV3DowngradeSuccess | SceneV3DowngradeFailure

function fillRenderingV3(value: unknown): Record<string, unknown> {
  const source = isRecord(value) ? value : {}
  const shadows = isRecord(source.shadows) ? source.shadows : {}
  const ground = isRecord(source.ground) ? source.ground : {}
  const postProcessing = isRecord(source.postProcessing) ? source.postProcessing : {}
  const effects = Array.isArray(postProcessing.effects) ? postProcessing.effects : []

  return {
    ...source,
    version: source.version ?? DEFAULT_SCENE_RENDERING_V3.version,
    shadows: { ...DEFAULT_SCENE_RENDERING_V3.shadows, ...shadows },
    ground: { ...DEFAULT_SCENE_RENDERING_V3.ground, ...ground },
    postProcessing: {
      ...createDefaultPostProcessing(),
      ...postProcessing,
      effects,
    },
  }
}

function fillEnvironmentV3(value: unknown): Record<string, unknown> {
  const source = isRecord(value) ? value : {}
  return {
    ...source,
    environmentIntensity: source.environmentIntensity ?? 1,
  }
}

function fillMaterialsV3(value: unknown): unknown {
  if (!isRecord(value)) return value

  const result: Record<string, unknown> = {}
  for (const [id, material] of Object.entries(value)) {
    result[id] = isRecord(material)
      ? { ...material, envMapIntensity: material.envMapIntensity ?? 1 }
      : material
  }
  return result
}

function fillNodesV3(value: unknown): unknown {
  if (!Array.isArray(value)) return value

  return value.map((node) => {
    if (!isRecord(node)) return node
    if (node.type !== 'light' || !isRecord(node.light)) return node
    if (node.light.kind !== 'hemisphere') return node
    if (node.light.groundColor !== undefined) return node

    return {
      ...node,
      light: {
        ...node.light,
        groundColor: RENDER_PROFILE_HEMISPHERE_GROUND_COLOR,
      },
    }
  })
}

function fillEditorV3(value: unknown): Record<string, unknown> {
  const source = isRecord(value) ? value : {}
  return {
    ...source,
    bookmarks: Array.isArray(source.bookmarks) ? source.bookmarks : [],
  }
}

/**
 * v1/v2 → v3（v3 原样返回）。
 * 不做 Zod 校验；调用方应随后使用 `parseSceneV3` 验证结构。
 */
export function migrateSceneV3(value: unknown): SceneV3MigrationResult {
  if (!isRecord(value)) {
    return { ok: false, reason: 'not_object', message: '场景必须是 JSON 对象' }
  }

  const versionResult = readVersion(value)
  if (versionResult.ok === false) {
    return { ok: false, reason: 'invalid_version', message: versionResult.message }
  }

  const { version, assumed } = versionResult
  if (version > SCENE_V3_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'unsupported_version',
      message: `不支持的场景版本 ${version}，当前最高支持 v${SCENE_V3_SCHEMA_VERSION}`,
    }
  }

  const warnings: SceneV3MigrationWarning[] = []
  if (assumed) {
    warnings.push({
      code: 'ASSUMED_V1',
      message: '场景缺少 schemaVersion，已按 v1 升级到 v3',
      path: 'schemaVersion',
    })
  }

  if (version === SCENE_V3_SCHEMA_VERSION) {
    return {
      ok: true,
      scene: cloneScene(value),
      fromVersion: version,
      toVersion: SCENE_V3_SCHEMA_VERSION,
      migrated: false,
      warnings,
    }
  }

  const scene = cloneScene(value)
  scene.schemaVersion = SCENE_V3_SCHEMA_VERSION
  scene.rendering = fillRenderingV3(scene.rendering)
  scene.environment = fillEnvironmentV3(scene.environment)
  scene.materials = fillMaterialsV3(scene.materials)
  scene.nodes = fillNodesV3(scene.nodes)
  scene.editor = fillEditorV3(scene.editor)

  return {
    ok: true,
    scene,
    fromVersion: version,
    toVersion: SCENE_V3_SCHEMA_VERSION,
    migrated: true,
    warnings,
  }
}

function isDefaultHemisphereGround(value: unknown): boolean {
  return (
    typeof value === 'string' &&
    value.toLowerCase() === RENDER_PROFILE_HEMISPHERE_GROUND_COLOR.toLowerCase()
  )
}

function collectDowngradeBlockers(scene: Record<string, unknown>): SceneV3DowngradeBlocker[] {
  const blockers: SceneV3DowngradeBlocker[] = []
  const rendering = isRecord(scene.rendering) ? scene.rendering : {}

  const postProcessing = isRecord(rendering.postProcessing) ? rendering.postProcessing : null
  if (postProcessing) {
    const effects = Array.isArray(postProcessing.effects) ? postProcessing.effects : []
    const enabled =
      postProcessing.enabled === true ||
      effects.some((effect) => isRecord(effect) && effect.enabled === true)
    if (enabled) {
      blockers.push({
        path: 'rendering.postProcessing',
        feature: 'postProcessing',
        message: '后处理已启用，v2 无法表达',
      })
    }
  }

  const shadows = isRecord(rendering.shadows) ? rendering.shadows : {}
  if (shadows.type !== undefined && shadows.type !== 'pcfsoft') {
    blockers.push({
      path: 'rendering.shadows.type',
      feature: 'softShadows',
      message: '仅 PCFSoft 可降级到 v2，VSM 会丢失',
    })
  }
  if (shadows.radius !== undefined && shadows.radius !== 1) {
    blockers.push({
      path: 'rendering.shadows.radius',
      feature: 'softShadows',
      message: '非默认阴影半径会丢失',
    })
  }

  const environment = isRecord(scene.environment) ? scene.environment : {}
  if (environment.environmentIntensity !== undefined && environment.environmentIntensity !== 1) {
    blockers.push({
      path: 'environment.environmentIntensity',
      feature: 'environmentIntensity',
      message: '非默认环境强度会丢失',
    })
  }

  if (isRecord(scene.materials)) {
    for (const [id, material] of Object.entries(scene.materials)) {
      if (
        isRecord(material) &&
        material.envMapIntensity !== undefined &&
        material.envMapIntensity !== 1
      ) {
        blockers.push({
          path: `materials.${id}.envMapIntensity`,
          feature: 'envMapIntensity',
          message: '非默认材质环境反射强度会丢失',
        })
      }
    }
  }

  if (Array.isArray(scene.nodes)) {
    scene.nodes.forEach((node, index) => {
      if (!isRecord(node)) return

      if (node.type === 'mesh' && isRecord(node.geometry)) {
        const kind = node.geometry.kind
        if (kind === 'procedural') {
          blockers.push({
            path: `nodes[${index}].geometry`,
            feature: 'proceduralGeometry',
            message: '程序化曲面无法降级到 v2',
          })
        } else if (kind === 'model' || typeof node.geometry.modelId === 'string') {
          blockers.push({
            path: `nodes[${index}].geometry`,
            feature: 'modelGeometry',
            message: '外部模型引用无法降级到 v2',
          })
        }
      }

      if (
        node.type === 'light' &&
        isRecord(node.light) &&
        node.light.kind === 'hemisphere' &&
        node.light.groundColor !== undefined &&
        !isDefaultHemisphereGround(node.light.groundColor)
      ) {
        blockers.push({
          path: `nodes[${index}].light.groundColor`,
          feature: 'hemisphereGroundColor',
          message: '非默认半球地色会丢失',
        })
      }
    })
  }

  if (isRecord(scene.animation)) {
    blockers.push({
      path: 'animation',
      feature: 'animation',
      message: '关键帧动画无法降级到 v2',
    })
  }

  const editor = isRecord(scene.editor) ? scene.editor : {}
  if (Array.isArray(editor.bookmarks) && editor.bookmarks.length > 0) {
    blockers.push({
      path: 'editor.bookmarks',
      feature: 'cameraBookmarks',
      message: '视角书签无法降级到 v2',
    })
  }

  return blockers
}

/**
 * v3 → v2，仅供“兼容导出”。
 * - 未使用任何 v3 专有能力时才允许，并逐项告警被丢弃的默认字段；
 * - 使用了 v3 能力则拒绝，返回 blockers 供 UI 列出。
 */
export function downgradeSceneV3(value: unknown): SceneV3DowngradeResult {
  if (!isRecord(value)) {
    return {
      ok: false,
      reason: 'not_object',
      message: '场景必须是 JSON 对象',
      blockers: [],
    }
  }

  const versionResult = readVersion(value)
  if (versionResult.ok === false) {
    return {
      ok: false,
      reason: 'invalid_version',
      message: versionResult.message,
      blockers: [],
    }
  }

  const { version, assumed } = versionResult
  if (version > SCENE_V3_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'unsupported_version',
      message: `不支持的场景版本 ${version}，当前最高支持 v${SCENE_V3_SCHEMA_VERSION}`,
      blockers: [],
    }
  }

  const warnings: SceneV3MigrationWarning[] = []
  if (assumed) {
    warnings.push({
      code: 'ASSUMED_V1',
      message: '场景缺少 schemaVersion，按 v1 原样输出',
      path: 'schemaVersion',
    })
  }

  if (version < SCENE_V3_SCHEMA_VERSION) {
    return {
      ok: true,
      scene: cloneScene(value),
      fromVersion: version,
      toVersion: SCENE_SCHEMA_VERSION,
      downgraded: false,
      warnings,
    }
  }

  const blockers = collectDowngradeBlockers(value)
  if (blockers.length > 0) {
    return {
      ok: false,
      reason: 'v3_features_in_use',
      message: '场景使用了 v3 专有能力，不能降级到 v2',
      blockers,
    }
  }

  const scene = cloneScene(value)
  scene.schemaVersion = SCENE_SCHEMA_VERSION

  const pushDropped = (path: string, message: string) => {
    warnings.push({ code: 'V3_FIELDS_DROPPED', message, path })
  }

  if (isRecord(scene.rendering)) {
    const rendering = scene.rendering
    if (isRecord(rendering.postProcessing)) {
      delete rendering.postProcessing
      pushDropped('rendering.postProcessing', 'v3 后处理配置无法在 v2 表达，已丢弃')
    }
    if (isRecord(rendering.shadows)) {
      if (rendering.shadows.type !== undefined) {
        delete rendering.shadows.type
        pushDropped('rendering.shadows.type', 'v3 阴影类型无法在 v2 表达，已丢弃')
      }
      if (rendering.shadows.radius !== undefined) {
        delete rendering.shadows.radius
        pushDropped('rendering.shadows.radius', 'v3 阴影半径无法在 v2 表达，已丢弃')
      }
    }
  }

  if (isRecord(scene.environment) && scene.environment.environmentIntensity !== undefined) {
    delete scene.environment.environmentIntensity
    pushDropped('environment.environmentIntensity', 'v3 环境强度无法在 v2 表达，已丢弃')
  }

  if (isRecord(scene.materials)) {
    let dropped = false
    for (const material of Object.values(scene.materials)) {
      if (isRecord(material) && material.envMapIntensity !== undefined) {
        delete material.envMapIntensity
        dropped = true
      }
    }
    if (dropped) {
      pushDropped('materials.*.envMapIntensity', 'v3 材质环境反射强度无法在 v2 表达，已丢弃')
    }
  }

  if (Array.isArray(scene.nodes)) {
    let dropped = false
    let droppedAutoDoor = false
    let droppedMotion = false
    let droppedExplode = false
    for (const node of scene.nodes) {
      if (!isRecord(node)) continue
      if (node.autoDoor !== undefined) {
        delete node.autoDoor
        droppedAutoDoor = true
      }
      if (node.motion !== undefined) {
        delete node.motion
        droppedMotion = true
      }
      if (node.explode !== undefined) {
        delete node.explode
        droppedExplode = true
      }
      if (node.type === 'light' && isRecord(node.light)) {
        if (node.light.groundColor !== undefined) {
          delete node.light.groundColor
          dropped = true
        }
      }
    }
    if (dropped) {
      pushDropped('nodes[].light.groundColor', 'v3 半球地色无法在 v2 表达，已丢弃')
    }
    if (droppedAutoDoor) {
      pushDropped('nodes[].autoDoor', '自动门组件无法在 v2 表达，已丢弃')
    }
    if (droppedMotion) {
      pushDropped('nodes[].motion', '节点动效无法在 v2 表达，已丢弃')
    }
    if (droppedExplode) {
      pushDropped('nodes[].explode', '节点拆解无法在 v2 表达，已丢弃')
    }
  }

  if (isRecord(scene.editor) && scene.editor.bookmarks !== undefined) {
    delete scene.editor.bookmarks
    pushDropped('editor.bookmarks', 'v3 视角书签无法在 v2 表达，已丢弃')
  }

  return {
    ok: true,
    scene,
    fromVersion: SCENE_V3_SCHEMA_VERSION,
    toVersion: SCENE_SCHEMA_VERSION,
    downgraded: true,
    warnings,
  }
}

export type ParseSceneV3Result =
  | {
      success: true
      data: SceneV3
      /** 是否由 v1/v2 透明升级而来。 */
      migrated: boolean
      warnings: SceneV3MigrationWarning[]
    }
  | { success: false; issues: z.ZodIssue[] }

/**
 * v3 解析入口：先迁移再校验。仅在明确需要 v3 的调用方中使用；
 * 线上保存/发布仍走 v2 的 `parseScene`，直到 V2.1.1 统一切换。
 */
export function parseSceneV3(
  value: unknown,
  limits: SceneValidationLimits = {},
): ParseSceneV3Result {
  const migration = migrateSceneV3(value)
  if (migration.ok === false) {
    const issue: z.ZodIssue = {
      code: 'custom',
      message: migration.message,
      path: migration.reason === 'unsupported_version' ? ['schemaVersion'] : [],
      input: value,
    }
    return { success: false, issues: [issue] }
  }

  const result = createSceneV3Schema(limits).safeParse(migration.scene)
  if (!result.success) {
    return { success: false, issues: result.error.issues }
  }

  return {
    success: true,
    data: result.data,
    migrated: migration.migrated,
    warnings: migration.warnings,
  }
}

/** v2 旧契约版本号；v3 写入请用 `SCENE_V3_SCHEMA_VERSION`。保留常量便于调用方断言。 */
export const ACTIVE_SCENE_SCHEMA_VERSION = SCENE_SCHEMA_VERSION
export const LEGACY_SCENE_SCHEMA_VERSION = SCENE_LEGACY_SCHEMA_VERSION
