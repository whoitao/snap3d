import { describe, expect, it } from 'vitest'

import { computeSceneBudget } from './budget'
import type { Scene, SceneNode } from './schema'
import {
  createApplianceTemplateScene,
  createInteriorTemplateScene,
  type ApplianceTemplateVariant,
  type InteriorTemplateVariant,
} from './templates'
import { composeSceneV3, DEFAULT_SCENE_V3_PRESENTATION } from './v3-presentation'

const APPLIANCE_VARIANTS: ApplianceTemplateVariant[] = ['fridge', 'washer', 'kitchen']
const INTERIOR_VARIANTS: InteriorTemplateVariant[] = ['living', 'bedroom', 'dining', 'empty']

const meshes = (scene: Scene): Extract<SceneNode, { type: 'mesh' }>[] =>
  scene.nodes.filter((node): node is Extract<SceneNode, { type: 'mesh' }> => node.type === 'mesh')

describe('B3 家电模板', () => {
  it.each(APPLIANCE_VARIANTS)('%s 可 compose v3 且节点 ≤60', (variant) => {
    const scene = createApplianceTemplateScene(variant, { now: new Date(1_700_000_000_000) })
    expect(scene.nodes.length).toBeLessThanOrEqual(60)
    expect(scene.projectType).toBe('appliance')

    const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION, {
      maxNodes: 300,
      maxShadowLights: 6,
    })
    expect(composed.success).toBe(true)
    if (!composed.success) return
    expect(composed.data.schemaVersion).toBe(3)
    expect(composed.data.nodes.length).toBe(scene.nodes.length)
  })

  it.each(APPLIANCE_VARIANTS)('%s 面数在 200k 预算内', (variant) => {
    const scene = createApplianceTemplateScene(variant)
    const budget = computeSceneBudget(scene, { limits: { maxTriangles: 200_000 } })
    expect(budget.ok).toBe(true)
  })

  it('洗衣机含前开门门圈与旋钮，厨房含灶眼与油烟机', () => {
    const washer = createApplianceTemplateScene('washer')
    expect(meshes(washer).some((node) => node.name === '门圈')).toBe(true)
    expect(meshes(washer).some((node) => node.name === '程序旋钮')).toBe(true)

    const kitchen = createApplianceTemplateScene('kitchen')
    expect(meshes(kitchen).filter((node) => node.name.startsWith('灶眼')).length).toBe(2)
    expect(meshes(kitchen).some((node) => node.name === '油烟机罩')).toBe(true)
  })
})

describe('B3 空间模板', () => {
  it.each(INTERIOR_VARIANTS)('%s 可 compose v3 且节点 ≤80', (variant) => {
    const scene = createInteriorTemplateScene(variant, { now: new Date(1_700_000_000_000) })
    expect(scene.nodes.length).toBeLessThanOrEqual(80)
    expect(scene.projectType).toBe('interior')

    const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION, {
      maxNodes: 500,
      maxShadowLights: 8,
    })
    expect(composed.success).toBe(true)
    if (!composed.success) return
    expect(composed.data.schemaVersion).toBe(3)
  })

  it.each(INTERIOR_VARIANTS)('%s 面数在 300k 预算内', (variant) => {
    const scene = createInteriorTemplateScene(variant)
    const budget = computeSceneBudget(scene, { limits: { maxTriangles: 300_000 } })
    expect(budget.ok).toBe(true)
  })

  it('卧室含床/衣柜，餐厨含四把餐椅，空房只有壳体', () => {
    const bedroom = createInteriorTemplateScene('bedroom')
    expect(meshes(bedroom).some((node) => node.name === '床架')).toBe(true)
    expect(meshes(bedroom).some((node) => node.name === '衣柜柜体')).toBe(true)

    const dining = createInteriorTemplateScene('dining')
    expect(meshes(dining).filter((node) => node.name.endsWith('靠背')).length).toBe(4)

    const empty = createInteriorTemplateScene('empty')
    expect(meshes(empty).some((node) => node.name === '床架')).toBe(false)
    expect(meshes(empty).filter((node) => node.name.endsWith('墙')).length).toBe(3)
  })
})
