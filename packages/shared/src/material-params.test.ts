import { describe, expect, it } from 'vitest'

import {
  DEFAULT_MATERIAL_PARAMS,
  DEFAULT_TEXTURE_TRANSFORM,
  materialParamsSchema,
  resolveTextureTransform,
} from './content'

const LEGACY_PARAMS = {
  baseColor: '#ffffff',
  metalness: 0.2,
  roughness: 0.8,
  opacity: 1,
  emissive: '#000000',
  emissiveIntensity: 0,
  map: 'textures/a.png',
  normalMap: null,
  roughnessMap: null,
  mapRepeat: [3, 4] as [number, number],
}

describe('materialParamsSchema（B4 向后兼容）', () => {
  it('旧场景只含三个贴图与 mapRepeat 时可解析，并补齐新字段默认值', () => {
    const parsed = materialParamsSchema.parse(LEGACY_PARAMS)

    expect(parsed.mapRepeat).toEqual([3, 4])
    expect(parsed.aoMap).toBeNull()
    expect(parsed.metalnessMap).toBeNull()
    expect(parsed.emissiveMap).toBeNull()
    expect(parsed.alphaMap).toBeNull()
    expect(parsed.normalScale).toEqual([1, 1])
    expect(parsed.flatShading).toBe(false)
    expect(parsed.side).toBe('double')
    expect(parsed.alphaTest).toBe(0)
    // 可选字段不凭空生成，保证旧场景 JSON 的字节稳定。
    expect(parsed.textureTransforms).toBeUndefined()
  })

  it('接受逐通道变换与高级字段', () => {
    const parsed = materialParamsSchema.parse({
      ...DEFAULT_MATERIAL_PARAMS,
      textureTransforms: {
        map: { repeat: [2, 2], offset: [0.5, 0], rotation: 90 },
        normalMap: { repeat: [1, 1], offset: [0, 0], rotation: 0 },
      },
      normalScale: [2, 1.5],
      flatShading: true,
      side: 'front',
      alphaTest: 0.5,
    })

    expect(parsed.textureTransforms?.map?.rotation).toBe(90)
    expect(parsed.normalScale).toEqual([2, 1.5])
    expect(parsed.flatShading).toBe(true)
    expect(parsed.side).toBe('front')
    expect(parsed.alphaTest).toBe(0.5)
  })

  it('拒绝非法的渲染面与越界参数', () => {
    expect(() => materialParamsSchema.parse({ ...DEFAULT_MATERIAL_PARAMS, side: 'both' })).toThrow()
    expect(() => materialParamsSchema.parse({ ...DEFAULT_MATERIAL_PARAMS, alphaTest: 2 })).toThrow()
  })
})

describe('resolveTextureTransform', () => {
  it('旧 mapRepeat 只作用于 map 通道', () => {
    expect(resolveTextureTransform(LEGACY_PARAMS, 'map').repeat).toEqual([3, 4])
    expect(resolveTextureTransform(LEGACY_PARAMS, 'aoMap')).toEqual(DEFAULT_TEXTURE_TRANSFORM)
  })

  it('显式通道变换优先于 mapRepeat', () => {
    const params = {
      mapRepeat: [3, 4] as [number, number],
      textureTransforms: {
        map: {
          repeat: [1, 2] as [number, number],
          offset: [0.25, 0] as [number, number],
          rotation: 30,
        },
      },
    }

    expect(resolveTextureTransform(params, 'map')).toEqual({
      repeat: [1, 2],
      offset: [0.25, 0],
      rotation: 30,
    })
  })
})
