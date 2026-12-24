import { describe, expect, it } from 'vitest'

import {
  CLIENT_CAPABILITIES_HEADER,
  CURRENT_CLIENT_SCENE_CAPABILITIES,
  detectSceneCapabilityGate,
  formatClientCapabilities,
  missingCapabilities,
  readClientCapabilities,
  requiredCapabilities,
  SCENE_CAPABILITIES,
} from './capabilities'

describe('M0-3 · 场景能力协商', () => {
  it('空场景/无新字段场景不要求任何能力', () => {
    expect(requiredCapabilities(null)).toEqual([])
    expect(requiredCapabilities({})).toEqual([])
    expect(requiredCapabilities({ nodes: [], materials: {} })).toEqual([])
  })

  it('按固定顺序识别新字段，并忽略空数组', () => {
    const scene = {
      animation: { tracks: [] },
      collections: [{ id: 'c1' }],
      nodes: [
        { type: 'mesh', modifiers: [{ type: 'boolean' }] },
        { type: 'mesh', materialSlots: ['mat_a'], groupSlots: [0] },
        { type: 'mesh', geometry: { kind: 'custom' } },
        { type: 'mesh', modifiers: [] },
      ],
      materials: {
        mat_a: { projection: 'triplanar' },
        mat_b: { name: '普通材质' },
      },
    }

    expect(requiredCapabilities(scene)).toEqual([
      'modifiers',
      'uvProjection',
      'materialSlots',
      'meshEdit',
      'animation',
      'collections',
    ])
  })

  it('M4：physical 物性与进阶灯光要求对应能力', () => {
    expect(
      requiredCapabilities({
        nodes: [
          { type: 'light', light: { kind: 'rectArea' } },
          { type: 'light', light: { kind: 'spot', ies: 'downlight' } },
          { type: 'light', light: { kind: 'point', colorTemperature: 3000 } },
          { type: 'light', light: { kind: 'spot', linkNodeIds: ['n_aaaaaaaa'] } },
          { type: 'light', light: { kind: 'spot', ies: 'off' } },
        ],
        materials: {
          mat_glass0001: { transmission: 0.9, clearcoat: 0.4 },
          mat_plain0001: { baseColor: '#ffffff', clearcoat: 0 },
        },
      }),
    ).toEqual(['physicalMaterial', 'lighting'])
  })

  it('只靠 faceSlots 也要求 materialSlots', () => {
    expect(
      requiredCapabilities({
        nodes: [{ type: 'mesh', faceSlots: [0, 1] }],
      }),
    ).toEqual(['materialSlots'])
  })

  it('解析客户端能力：去重、忽略未知值、保持固定顺序', () => {
    expect(readClientCapabilities('animation, modifiers modifiers,unknown')).toEqual([
      'modifiers',
      'animation',
    ])
    expect(readClientCapabilities('')).toEqual([])
    expect(readClientCapabilities(null)).toEqual([])
  })

  it('格式化能力声明与 missingCapabilities 稳定', () => {
    expect(formatClientCapabilities(['animation', 'modifiers', 'animation'])).toBe(
      'modifiers,animation',
    )

    expect(missingCapabilities(['modifiers', 'animation', 'collections'], ['animation'])).toEqual([
      'modifiers',
      'collections',
    ])
  })

  it('分享页门槛返回缺少的能力', () => {
    const scene = { nodes: [{ type: 'mesh', materialSlots: ['mat_a'] }] }
    expect(detectSceneCapabilityGate(scene, [])).toEqual(['materialSlots'])
    expect(detectSceneCapabilityGate(scene, ['materialSlots'])).toEqual([])
  })

  it('M5 客户端声明已实现能力，未实现能力仍被拦截', () => {
    expect(CURRENT_CLIENT_SCENE_CAPABILITIES).toEqual([
      'modifiers',
      'uvProjection',
      'materialSlots',
      'meshEdit',
      'physicalMaterial',
      'lighting',
      'collections',
      'animation',
      'linkedInstances',
    ])
    expect(SCENE_CAPABILITIES).toContain('modifiers')

    // 旧客户端只声明 M0 能力时，M2/M3 字段仍应要求升级。
    expect(
      missingCapabilities(
        requiredCapabilities({
          nodes: [
            { type: 'mesh', modifiers: [{ type: 'bevel' }] },
            { type: 'mesh', geometry: { kind: 'custom' } },
          ],
          materials: { mat_a: { projection: 'box' } },
        }),
        [],
      ),
    ).toEqual(['modifiers', 'uvProjection', 'meshEdit'])

    // M5 动画能力已实现并声明；未实现的能力仍被拦截。
    expect(CURRENT_CLIENT_SCENE_CAPABILITIES).toContain('animation')
    expect(CURRENT_CLIENT_SCENE_CAPABILITIES).not.toContain('particles')
    expect(CURRENT_CLIENT_SCENE_CAPABILITIES).toContain('collections')
    expect(CLIENT_CAPABILITIES_HEADER).toBe('x-snap3d-capabilities')
  })
})
