import { resolveFeatureFlags } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import {
  SCENE_SCHEMA_VERSION,
  SCENE_V3_SCHEMA_VERSION,
  createDefaultScene,
  detectSceneVersionGate,
  isPrematureV3Write,
  migrateSceneV3,
  readSceneSchemaVersion,
  resolveSceneWritePolicy,
} from './index'

function v3Scene(): Record<string, unknown> {
  const migrated = migrateSceneV3(createDefaultScene({ projectType: 'generic' }))
  if (!migrated.ok) throw new Error(migrated.message)
  return migrated.scene
}

describe('V2.1.0 · 旧客户端 v3 硬门槛', () => {
  it('支持上限仍是 v2，v3 为当前写入版本', () => {
    expect(SCENE_SCHEMA_VERSION).toBe(2)
    expect(SCENE_V3_SCHEMA_VERSION).toBe(3)
  })

  it('读取 schemaVersion 时忽略缺失与非整数', () => {
    expect(readSceneSchemaVersion({ schemaVersion: 2 })).toBe(2)
    expect(readSceneSchemaVersion({ schemaVersion: '3' })).toBeNull()
    expect(readSceneSchemaVersion({ schemaVersion: 2.5 })).toBeNull()
    expect(readSceneSchemaVersion({})).toBeNull()
    expect(readSceneSchemaVersion(null)).toBeNull()
  })

  it('v3 场景命中门槛并给出双方版本', () => {
    expect(detectSceneVersionGate(v3Scene())).toEqual({
      currentVersion: 3,
      supportedVersion: 2,
    })
  })

  it('v1/v2 与缺失版本不命中门槛', () => {
    expect(detectSceneVersionGate(createDefaultScene({ projectType: 'generic' }))).toBeNull()
    expect(detectSceneVersionGate({ schemaVersion: 1 })).toBeNull()
    expect(detectSceneVersionGate({ nodes: [] })).toBeNull()
    expect(detectSceneVersionGate('not-a-scene')).toBeNull()
  })

  it('显式支持版本可让同一份数据通过', () => {
    expect(detectSceneVersionGate(v3Scene(), SCENE_V3_SCHEMA_VERSION)).toBeNull()
  })
})

describe('V2.1.0 · 保存/发布写入策略', () => {
  it('默认打开 sceneV3，保存与发布都写 v3', () => {
    const policy = resolveSceneWritePolicy(resolveFeatureFlags())
    expect(policy).toMatchObject({
      saveVersion: SCENE_V3_SCHEMA_VERSION,
      publishVersion: SCENE_V3_SCHEMA_VERSION,
      v3Enabled: true,
      v3WriteReady: true,
    })
    expect(isPrematureV3Write(policy)).toBe(false)
  })

  it('显式关闭 sceneV3 时写入口径回退到 v2', () => {
    const policy = resolveSceneWritePolicy(resolveFeatureFlags({ sceneV3: false }))
    expect(policy).toMatchObject({
      saveVersion: SCENE_SCHEMA_VERSION,
      publishVersion: SCENE_SCHEMA_VERSION,
      v3Enabled: false,
    })
    expect(isPrematureV3Write(policy)).toBe(false)
  })

  it('发布始终跟随保存版本，不存在独立分叉', () => {
    for (const sceneV3 of [false, true]) {
      const policy = resolveSceneWritePolicy(resolveFeatureFlags({ sceneV3 }))
      expect(policy.publishVersion).toBe(policy.saveVersion)
    }
  })
})
