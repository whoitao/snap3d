import { z } from 'zod'

import {
  DEFAULT_SCENE_RENDERING,
  SCENE_LEGACY_SCHEMA_VERSION,
  SCENE_SCHEMA_VERSION,
  createSceneSchema,
  type Scene,
  type SceneValidationLimits,
} from './schema'

/**
 * Scene 版本迁移（A1）。
 *
 * 设计约束：
 * - 纯函数：不读写全局状态、不修改入参，只返回新对象。
 * - 加法升级：v1 → v2 只补 `rendering` 与 `schemaVersion`，其余字段原样保留，
 *   因此不会丢信息，也不会让旧端读到缺失结构。
 * - 幂等：对已是 v2 的输入再迁移，输出与输入逐字节一致。
 * - 降级显式：v2 → v1 丢弃 v2 专有字段；有实际信息损失时返回 warning，由调用方记录。
 * - 迁移只做结构升级，不做业务校验；校验仍由 `parseScene` / `createSceneSchema` 完成。
 */

export type SceneMigrationWarningCode = 'ASSUMED_V1' | 'RENDERING_DROPPED' | 'FIELD_DROPPED'

export interface SceneMigrationWarning {
  code: SceneMigrationWarningCode
  message: string
  path?: string
}

export type SceneMigrationFailureReason = 'not_object' | 'invalid_version' | 'unsupported_version'

export interface SceneMigrationSuccess {
  ok: true
  /** v2 形状的场景（尚未经过 Zod 校验）。 */
  scene: Record<string, unknown>
  fromVersion: number
  toVersion: typeof SCENE_SCHEMA_VERSION
  /** 本次是否真的发生了升级；已是当前版本时为 false。 */
  migrated: boolean
  warnings: SceneMigrationWarning[]
}

export interface SceneMigrationFailure {
  ok: false
  reason: SceneMigrationFailureReason
  message: string
}

export type SceneMigrationResult = SceneMigrationSuccess | SceneMigrationFailure

export interface SceneDowngradeSuccess {
  ok: true
  /** v1 形状的场景（尚未经过 Zod 校验）。 */
  scene: Record<string, unknown>
  fromVersion: number
  toVersion: typeof SCENE_LEGACY_SCHEMA_VERSION
  downgraded: boolean
  warnings: SceneMigrationWarning[]
}

export interface SceneDowngradeFailure {
  ok: false
  reason: SceneMigrationFailureReason
  message: string
}

export type SceneDowngradeResult = SceneDowngradeSuccess | SceneDowngradeFailure

const V1_TOP_LEVEL_KEYS = new Set([
  'schemaVersion',
  'meta',
  'projectType',
  'units',
  'environment',
  'materials',
  'nodes',
  'editor',
])

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** 场景数据来自 JSON，深拷贝用 structuredClone 即可；优先保留 undefined 之外的原始值。 */
export function cloneScene(value: Record<string, unknown>): Record<string, unknown> {
  if (typeof structuredClone === 'function') {
    return structuredClone(value)
  }
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>
}

export function readVersion(
  value: Record<string, unknown>,
): { ok: true; version: number; assumed: boolean } | { ok: false; message: string } {
  const raw = value.schemaVersion
  if (raw === undefined) {
    // 极早期/手工构造的场景没有版本号，按 v1 处理并在迁移结果里告警。
    return { ok: true, version: SCENE_LEGACY_SCHEMA_VERSION, assumed: true }
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1) {
    return { ok: false, message: `场景 schemaVersion 非法：${String(raw)}` }
  }
  return { ok: true, version: raw, assumed: false }
}

/** 保留已有值，只补缺失字段；非法值原样保留，交给后续 schema 校验暴露。 */
function fillRenderingDefaults(value: unknown): Record<string, unknown> {
  const source = isRecord(value) ? value : {}
  const shadows = isRecord(source.shadows) ? source.shadows : {}
  const ground = isRecord(source.ground) ? source.ground : {}

  return {
    ...source,
    version: source.version ?? DEFAULT_SCENE_RENDERING.version,
    shadows: { ...DEFAULT_SCENE_RENDERING.shadows, ...shadows },
    ground: { ...DEFAULT_SCENE_RENDERING.ground, ...ground },
  }
}

/**
 * v1 → v2（或原样返回 v2）。
 * 不做 Zod 校验；调用方应随后使用 `parseScene` 验证结构。
 */
export function migrateScene(value: unknown): SceneMigrationResult {
  if (!isRecord(value)) {
    return { ok: false, reason: 'not_object', message: '场景必须是 JSON 对象' }
  }

  const versionResult = readVersion(value)
  if (versionResult.ok === false) {
    return { ok: false, reason: 'invalid_version', message: versionResult.message }
  }

  const { version, assumed } = versionResult
  if (version > SCENE_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'unsupported_version',
      message: `不支持的场景版本 ${version}，当前最高支持 v${SCENE_SCHEMA_VERSION}`,
    }
  }

  const warnings: SceneMigrationWarning[] = []
  if (assumed) {
    warnings.push({
      code: 'ASSUMED_V1',
      message: '场景缺少 schemaVersion，已按 v1 升级',
      path: 'schemaVersion',
    })
  }

  if (version === SCENE_SCHEMA_VERSION) {
    return {
      ok: true,
      scene: cloneScene(value),
      fromVersion: version,
      toVersion: SCENE_SCHEMA_VERSION,
      migrated: false,
      warnings,
    }
  }

  const scene = cloneScene(value)
  scene.schemaVersion = SCENE_SCHEMA_VERSION
  scene.rendering = fillRenderingDefaults(scene.rendering)

  return {
    ok: true,
    scene,
    fromVersion: SCENE_LEGACY_SCHEMA_VERSION,
    toVersion: SCENE_SCHEMA_VERSION,
    migrated: true,
    warnings,
  }
}

function isDefaultRendering(value: unknown): boolean {
  if (!isRecord(value)) return false
  const shadows = isRecord(value.shadows) ? value.shadows : {}
  const ground = isRecord(value.ground) ? value.ground : {}
  const defaults = DEFAULT_SCENE_RENDERING

  return (
    value.version === defaults.version &&
    shadows.enabled === defaults.shadows.enabled &&
    shadows.mapSize === defaults.shadows.mapSize &&
    ground.enabled === defaults.ground.enabled &&
    ground.color === defaults.ground.color &&
    ground.size === defaults.ground.size
  )
}

/**
 * v2 → v1，供旧客户端 / 旧分享页读取。
 * - `rendering` 为默认值时直接删除（无损，不告警）；
 * - `rendering` 被改过则删除并产出 `RENDERING_DROPPED` 告警；
 * - 其他 v2 专有顶层字段删除并产出 `FIELD_DROPPED` 告警。
 * 注意：若未来 v2 在 environment / material / node 内部新增字段，
 * 需要同步补充这里的降级规则，否则旧端会因 strictObject 拒绝未知键。
 */
export function downgradeScene(value: unknown): SceneDowngradeResult {
  if (!isRecord(value)) {
    return { ok: false, reason: 'not_object', message: '场景必须是 JSON 对象' }
  }

  const versionResult = readVersion(value)
  if (versionResult.ok === false) {
    return { ok: false, reason: 'invalid_version', message: versionResult.message }
  }

  const { version, assumed } = versionResult
  if (version > SCENE_SCHEMA_VERSION) {
    return {
      ok: false,
      reason: 'unsupported_version',
      message: `不支持的场景版本 ${version}，当前最高支持 v${SCENE_SCHEMA_VERSION}`,
    }
  }

  const warnings: SceneMigrationWarning[] = []
  if (assumed) {
    warnings.push({
      code: 'ASSUMED_V1',
      message: '场景缺少 schemaVersion，按 v1 原样输出',
      path: 'schemaVersion',
    })
  }

  if (version === SCENE_LEGACY_SCHEMA_VERSION) {
    return {
      ok: true,
      scene: cloneScene(value),
      fromVersion: SCENE_LEGACY_SCHEMA_VERSION,
      toVersion: SCENE_LEGACY_SCHEMA_VERSION,
      downgraded: false,
      warnings,
    }
  }

  const scene = cloneScene(value)
  scene.schemaVersion = SCENE_LEGACY_SCHEMA_VERSION

  for (const key of Object.keys(scene)) {
    if (V1_TOP_LEVEL_KEYS.has(key)) continue

    if (key === 'rendering') {
      if (!isDefaultRendering(scene[key])) {
        warnings.push({
          code: 'RENDERING_DROPPED',
          message: 'v2 渲染配置无法在 v1 表达，已丢弃（旧端将使用默认光照/地面）',
          path: 'rendering',
        })
      }
    } else {
      warnings.push({
        code: 'FIELD_DROPPED',
        message: `v1 无法表达字段 ${key}，已丢弃`,
        path: key,
      })
    }

    delete scene[key]
  }

  return {
    ok: true,
    scene,
    fromVersion: SCENE_SCHEMA_VERSION,
    toVersion: SCENE_LEGACY_SCHEMA_VERSION,
    downgraded: true,
    warnings,
  }
}

export type ParseSceneResult =
  | {
      success: true
      data: Scene
      /** 是否由 v1（或缺失版本）透明升级而来。 */
      migrated: boolean
      warnings: SceneMigrationWarning[]
    }
  | { success: false; issues: z.ZodIssue[] }

/**
 * 统一解析入口（v2 规范形）：
 * 1. 先做版本迁移（v1 → v2），支持旧客户端与历史数据；
 * 2. 再用当前版本 schema 校验，失败返回 issues，方便 API 映射字段级错误。
 */
export function parseScene(value: unknown, limits: SceneValidationLimits = {}): ParseSceneResult {
  const migration = migrateScene(value)
  if (migration.ok === false) {
    const issue: z.ZodIssue = {
      code: 'custom',
      message: migration.message,
      path: migration.reason === 'unsupported_version' ? ['schemaVersion'] : [],
      input: value,
    }
    return { success: false, issues: [issue] }
  }

  const result = createSceneSchema(limits).safeParse(migration.scene)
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
