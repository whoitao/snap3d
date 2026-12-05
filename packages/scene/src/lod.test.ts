import type { EditableGeometry } from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

import {
  DEFAULT_LOD_HYSTERESIS,
  DEFAULT_LOD_NEAR,
  initialLodTier,
  isLodEligible,
  resolveLodTier,
} from './lod'

const SURFACE: EditableGeometry = {
  kind: 'procedural',
  shape: 'surfaceOfRevolution',
  profile: 'bowl',
  params: { radius: 0.4, height: 0.3, radialSegments: 12, heightSegments: 6 },
}

const BOX: EditableGeometry = {
  kind: 'primitive',
  shape: 'box',
  params: { width: 1, height: 1, depth: 1 },
}

describe('isLodEligible', () => {
  it('只有程序化曲面可切档', () => {
    expect(isLodEligible(SURFACE)).toBe(true)
    expect(isLodEligible(BOX)).toBe(false)
    expect(isLodEligible({ kind: 'model' })).toBe(false)
    expect(isLodEligible(null)).toBe(false)
    expect(isLodEligible(undefined)).toBe(false)
  })
})

describe('initialLodTier', () => {
  it('关闭 LOD 时沿用回退档', () => {
    expect(initialLodTier(0, false, 'full')).toBe('full')
    expect(initialLodTier(100, false, 'preview')).toBe('preview')
  })

  it('开启时按初始距离取档', () => {
    expect(initialLodTier(DEFAULT_LOD_NEAR - 1, true, 'preview')).toBe('full')
    expect(initialLodTier(DEFAULT_LOD_NEAR + 1, true, 'full')).toBe('preview')
  })
})

describe('resolveLodTier', () => {
  it('远于阈值切预览、近于回滞带切全精度', () => {
    expect(resolveLodTier(DEFAULT_LOD_NEAR + DEFAULT_LOD_HYSTERESIS, 'full', true)).toBe('preview')
    expect(resolveLodTier(DEFAULT_LOD_NEAR - DEFAULT_LOD_HYSTERESIS, 'preview', true)).toBe('full')
  })

  it('回滞带内保持当前档，避免抖动', () => {
    expect(resolveLodTier(DEFAULT_LOD_NEAR, 'full', true)).toBe('full')
    expect(resolveLodTier(DEFAULT_LOD_NEAR, 'preview', true)).toBe('preview')
    // 刚越过远阈值一点点仍保持全精度。
    expect(resolveLodTier(DEFAULT_LOD_NEAR + DEFAULT_LOD_HYSTERESIS - 0.01, 'full', true)).toBe(
      'full',
    )
  })

  it('关闭 LOD 或距离非法时保持当前档', () => {
    expect(resolveLodTier(100, 'full', false)).toBe('full')
    expect(resolveLodTier(Number.NaN, 'preview', true)).toBe('preview')
  })

  it('支持自定义阈值', () => {
    expect(resolveLodTier(8, 'full', true, { near: 5, hysteresis: 0.5 })).toBe('preview')
    expect(resolveLodTier(4, 'preview', true, { near: 5, hysteresis: 0.5 })).toBe('full')
  })
})
