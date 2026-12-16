import { describe, expect, it } from 'vitest'

import {
  DEFAULT_FEATURE_FLAGS,
  FEATURE_FLAG_ENV_KEYS,
  FEATURE_FLAG_NAMES,
  isFeatureEnabled,
  resolveFeatureFlags,
  resolveFeatureFlagsFromEnv,
} from './features'

describe('V2.1.0 · 能力开关骨架', () => {
  it('默认只打开 sceneV3，其余能力默认关闭，且默认对象不被修改', () => {
    const before = { ...DEFAULT_FEATURE_FLAGS }
    expect(DEFAULT_FEATURE_FLAGS.sceneV3).toBe(true)
    expect(
      FEATURE_FLAG_NAMES.filter((name) => name !== 'sceneV3').every(
        (name) => DEFAULT_FEATURE_FLAGS[name] === false,
      ),
    ).toBe(true)

    const resolved = resolveFeatureFlags({ ibl: true })
    expect(resolved.ibl).toBe(true)
    expect(resolved.sceneV3).toBe(true)
    expect(resolved.postProcessing).toBe(false)
    expect(DEFAULT_FEATURE_FLAGS).toEqual(before)
    expect(Object.isFrozen(resolved)).toBe(true)
  })

  it('未知键被忽略，布尔值以外的覆盖不生效', () => {
    const resolved = resolveFeatureFlags({
      // 运行时可能读到旧配置，未知键不能抛错
      unknownFlag: true,
      sceneV3: 'yes',
    } as never)

    expect(resolved).toEqual(DEFAULT_FEATURE_FLAGS)
  })

  it('isFeatureEnabled 只在显式为 true 时返回 true', () => {
    const flags = resolveFeatureFlags({ modelImport: true })
    expect(isFeatureEnabled(flags, 'modelImport')).toBe(true)
    expect(isFeatureEnabled(flags, 'sceneV3')).toBe(true)
    expect(isFeatureEnabled(resolveFeatureFlags({ sceneV3: false }), 'sceneV3')).toBe(false)
  })

  it('环境变量未设置时保持默认（sceneV3 打开）', () => {
    expect(resolveFeatureFlagsFromEnv({})).toEqual(DEFAULT_FEATURE_FLAGS)
    expect(resolveFeatureFlagsFromEnv({ [FEATURE_FLAG_ENV_KEYS.sceneV3]: '  ' })).toEqual(
      DEFAULT_FEATURE_FLAGS,
    )
  })

  it('环境变量按明确布尔值打开/关闭对应开关', () => {
    const flags = resolveFeatureFlagsFromEnv({
      [FEATURE_FLAG_ENV_KEYS.sceneV3]: 'true',
      [FEATURE_FLAG_ENV_KEYS.ibl]: '1',
      [FEATURE_FLAG_ENV_KEYS.modelImport]: 'off',
    })

    expect(flags.sceneV3).toBe(true)
    expect(flags.ibl).toBe(true)
    expect(flags.modelImport).toBe(false)
    expect(flags.postProcessing).toBe(false)

    const rolledBack = resolveFeatureFlagsFromEnv({ [FEATURE_FLAG_ENV_KEYS.sceneV3]: 'false' })
    expect(rolledBack.sceneV3).toBe(false)
  })

  it('无法识别的环境变量值直接报错，避免静默失效', () => {
    expect(() =>
      resolveFeatureFlagsFromEnv({ [FEATURE_FLAG_ENV_KEYS.sceneV3]: 'enabled' }),
    ).toThrowError(/SNAP3D_FEATURE_SCENE_V3/)
  })

  it('M0 新增能力开关默认全部关闭', () => {
    const flags = resolveFeatureFlags({})
    expect(flags.modifiers).toBe(false)
    expect(flags.uvProjection).toBe(false)
    expect(flags.materialSlots).toBe(false)
    expect(flags.meshEdit).toBe(false)
    expect(flags.animation).toBe(false)
    expect(flags.collections).toBe(false)
  })

  it('M0 新增能力开关可由环境变量逐项打开', () => {
    const flags = resolveFeatureFlagsFromEnv({
      [FEATURE_FLAG_ENV_KEYS.modifiers]: '1',
      [FEATURE_FLAG_ENV_KEYS.meshEdit]: 'true',
      [FEATURE_FLAG_ENV_KEYS.animation]: 'on',
    })
    expect(flags.modifiers).toBe(true)
    expect(flags.meshEdit).toBe(true)
    expect(flags.animation).toBe(true)
    expect(flags.materialSlots).toBe(false)
  })
})
