import type { FeatureFlagState } from '@snap3d/shared'

import { SCENE_SCHEMA_VERSION } from './schema'
import { SCENE_V3_SCHEMA_VERSION } from './schema-v3'

/**
 * Scene 版本门槛与写入策略（V2.1.1 · Q1 已落地）
 * ==============================================
 *
 * Q1 决策（2026-12-05）：新保存/创建统一写 v3；旧客户端读到 v3 走硬门槛：
 * 提示刷新/升级，不做双版本降级 API；发布快照跟随保存版本，不单独分叉。
 *
 * 本模块只做纯判断，不修改数据：
 * - `detectSceneVersionGate` 必须在 `normalizeScene` 之前调用。normalize 对
 *   未知版本会尽力修复，旧场景会把 v3 静默降级成残缺场景；
 * - `resolveSceneWritePolicy` 是保存/发布共用的唯一开关来源。`sceneV3`
 *   默认开启；显式关闭时写回 v2，已有 v3 数据只读保留，不会被改写。
 */

export interface SceneVersionGate {
  /** 数据里的 schemaVersion。 */
  currentVersion: number
  /** 当前客户端/服务端能完整理解的最高版本。 */
  supportedVersion: number
}

/** 读取整数 schemaVersion；缺失或非法时返回 null（交给现有迁移逻辑处理）。 */
export function readSceneSchemaVersion(value: unknown): number | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const version = (value as { schemaVersion?: unknown }).schemaVersion
  return typeof version === 'number' && Number.isInteger(version) ? version : null
}

/**
 * 检测“场景版本高于当前支持版本”。命中时调用方应展示硬门槛，
 * 不得把原始数据继续交给 normalize/渲染。
 */
export function detectSceneVersionGate(
  value: unknown,
  supportedVersion: number = SCENE_SCHEMA_VERSION,
): SceneVersionGate | null {
  const currentVersion = readSceneSchemaVersion(value)
  if (currentVersion === null || currentVersion <= supportedVersion) return null

  return { currentVersion, supportedVersion }
}

/**
 * v3 写入功能就绪标记。V2.1.1 已完成 v3 契约、迁移、保存/发布/恢复与
 * 三端渲染，置为 true；保留常量便于在旧构建上继续硬拒绝 v3 写入。
 */
export const SCENE_V3_WRITE_READY = true

export interface SceneWritePolicy {
  /** 保存时应写入的版本。 */
  saveVersion: number
  /** 发布快照版本；Q1 决策：始终跟随保存。 */
  publishVersion: number
  /** Q1 闸门。 */
  v3Enabled: boolean
  /** 本构建是否真正支持 v3 写入。 */
  v3WriteReady: boolean
}

/**
 * 保存/发布唯一策略入口：
 * - `sceneV3` 开启（默认）→ save/publish 都是 v3；
 * - 显式关闭 → save/publish 回到 v2 写入口径；已存在的 v3 数据仍可读取。
 */
export function resolveSceneWritePolicy(flags: FeatureFlagState): SceneWritePolicy {
  const v3Enabled = flags.sceneV3 === true
  const targetVersion = v3Enabled ? SCENE_V3_SCHEMA_VERSION : SCENE_SCHEMA_VERSION

  return {
    saveVersion: targetVersion,
    // 跟随保存：不提供“保存 v3、发布 v2”之类的独立分叉。
    publishVersion: targetVersion,
    v3Enabled,
    v3WriteReady: SCENE_V3_WRITE_READY,
  }
}

/** 开关已打开但 v3 写入尚未接好：所有带场景的写入都应被显式拒绝。 */
export function isPrematureV3Write(policy: SceneWritePolicy): boolean {
  return policy.v3Enabled && !policy.v3WriteReady
}
