import { describe, expect, it } from 'vitest'

import { createLargeSceneFixture, createSceneV3Fixture } from './__fixtures__/scenes'
import {
  batchRename,
  filterNodeIds,
  isNodeVisibleWithCollections,
  removeCollectionCascade,
  visibleNodeIds,
} from './collections'
import {
  KELVIN_MAX,
  KELVIN_MIN,
  kelvinToHex,
  resolveIesLighting,
  resolveLightColor,
  resolveLinkedNodeIds,
} from './lighting'
import { createPhysicalMaterial } from './material'
import { estimateDrawCalls, lodEligibleNodeIds, planEditorInstancing } from './performance'
import { applyRenderQuality, resolveRenderQuality, suggestRenderQualityTier } from './quality'
import { resolveRenderProfile, type RenderProfile } from './render-profile'
import { sceneV3Schema, type LightSceneNodeV3, type SceneV3 } from './schema-v3'
import { computeTextureBudget } from './texture-budget'
import { exportSceneFile, sceneExportWarnings } from './three'
import type { Scene } from './schema'

const BOX_GEOMETRY = {
  kind: 'primitive',
  shape: 'box',
  params: { width: 1, height: 1, depth: 1 },
}

const ROOM_ID = 'col_group00001'

function firstMaterialId(raw: Record<string, unknown>): string {
  return Object.keys(raw.materials as Record<string, unknown>)[0]!
}

/** 在夹具里追加一个盒子；返回节点 id。 */
function addBox(
  raw: Record<string, unknown>,
  id: string,
  extra: Record<string, unknown> = {},
): string {
  const nodes = raw.nodes as Record<string, unknown>[]
  nodes.push({
    id,
    type: 'mesh',
    name: '盒子',
    parentId: null,
    transform: { position: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    locked: false,
    geometry: BOX_GEOMETRY,
    materialId: firstMaterialId(raw),
    castShadow: true,
    receiveShadow: true,
    ...extra,
  })
  return id
}

function sceneWith(mutate: (raw: Record<string, unknown>) => void): SceneV3 {
  const raw = structuredClone(createSceneV3Fixture())
  mutate(raw)
  return sceneV3Schema.parse(raw) as SceneV3
}

function sceneFixture(): SceneV3 {
  return sceneV3Schema.parse(createSceneV3Fixture()) as SceneV3
}

function readGlbJson(data: Uint8Array): Record<string, unknown> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const length = view.getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + length))) as Record<
    string,
    unknown
  >
}

const LIGHT_NODE = {
  id: 'n_m4light0001',
  type: 'light',
  name: 'M4 灯光',
  parentId: null,
  transform: { position: [0, 2.4, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
  visible: true,
  locked: false,
  light: {
    kind: 'spot',
    color: '#ffffff',
    intensity: 6,
    target: [0, 0, 0],
    castShadow: true,
    angle: 0.6,
    penumbra: 0.4,
  },
}

describe('M4-4 · 集合与批量改名', () => {
  const ROOM = 'col_group00001'
  const FURNITURE = 'col_group00002'

  it('集合可见性沿父链继承，节点归属参与渲染可见性', () => {
    const scene = sceneWith((raw) => {
      raw.collections = [
        { id: ROOM, name: '房间', parentId: null, visible: true, locked: false },
        { id: FURNITURE, name: '家具', parentId: ROOM, visible: true, locked: false },
      ]
      addBox(raw, 'n_m4box000001', { collectionId: FURNITURE })
    })

    const mesh = scene.nodes.find((node) => node.id === 'n_m4box000001')!
    expect(mesh.collectionId).toBe(FURNITURE)
    expect(isNodeVisibleWithCollections(mesh, scene.collections)).toBe(true)
    expect(visibleNodeIds(scene as unknown as Scene).has(mesh.id)).toBe(true)

    const hidden = sceneWith((raw) => {
      raw.collections = [
        { id: ROOM, name: '房间', parentId: null, visible: false, locked: false },
        { id: FURNITURE, name: '家具', parentId: ROOM, visible: true, locked: false },
      ]
      addBox(raw, 'n_m4box000001', { collectionId: FURNITURE })
    })
    expect(visibleNodeIds(hidden as unknown as Scene).has('n_m4box000001')).toBe(false)
  })

  it('拒绝集合环、未知集合引用与重复 ID', () => {
    const cyclic = structuredClone(createSceneV3Fixture())
    cyclic.collections = [
      { id: ROOM, name: 'A', parentId: FURNITURE, visible: true, locked: false },
      { id: FURNITURE, name: 'B', parentId: ROOM, visible: true, locked: false },
    ]
    expect(sceneV3Schema.safeParse(cyclic).success).toBe(false)

    const dangling = structuredClone(createSceneV3Fixture())
    addBox(dangling, 'n_m4box000001', { collectionId: 'col_missing0001' })
    expect(sceneV3Schema.safeParse(dangling).success).toBe(false)

    const duplicate = structuredClone(createSceneV3Fixture())
    duplicate.collections = [
      { id: ROOM, name: 'A', parentId: null, visible: true, locked: false },
      { id: ROOM, name: 'B', parentId: null, visible: true, locked: false },
    ]
    expect(sceneV3Schema.safeParse(duplicate).success).toBe(false)
  })

  it('过滤按集合子树 + 名称关键字；删除集合时后代删除、节点回到未归类', () => {
    const scene = sceneWith((raw) => {
      raw.collections = [
        { id: ROOM, name: '房间', parentId: null, visible: true, locked: false },
        { id: FURNITURE, name: '家具', parentId: ROOM, visible: true, locked: false },
      ]
      addBox(raw, 'n_m4box000001', { collectionId: FURNITURE, name: '会议桌' })
    })

    expect(
      filterNodeIds(scene as unknown as Scene, { collectionId: ROOM }).has('n_m4box000001'),
    ).toBe(true)
    expect(filterNodeIds(scene as unknown as Scene, { text: '会议' }).has('n_m4box000001')).toBe(
      true,
    )
    expect(filterNodeIds(scene as unknown as Scene, { text: '不存在' }).has('n_m4box000001')).toBe(
      false,
    )

    const removed = removeCollectionCascade(scene as unknown as Scene, ROOM)
    expect(removed.collections).toHaveLength(0)
    expect(
      removed.nodes.find((node) => node.id === 'n_m4box000001')?.collectionId ?? null,
    ).toBeNull()
  })

  it('批量改名：编号、前后缀、截断', () => {
    const nodes = [
      { id: 'n_a', name: '盒子' },
      { id: 'n_b', name: '盒子' },
    ]
    expect(batchRename(nodes, { prefix: '桌腿_', startIndex: 1, pad: 3 })).toEqual([
      { id: 'n_a', name: '桌腿_001' },
      { id: 'n_b', name: '桌腿_002' },
    ])
    expect(batchRename(nodes, { prefix: 'X_', suffix: '_Y' })).toEqual([
      { id: 'n_a', name: 'X_盒子_Y' },
      { id: 'n_b', name: 'X_盒子_Y' },
    ])
    expect(
      batchRename([{ id: 'n_a', name: '盒子' }], { prefix: 'P'.repeat(200) })[0]!.name.length,
    ).toBe(120)
  })
})

describe('M4-2 · 灯光进阶', () => {
  it('色温映射：低色温偏暖、高色温偏冷，边界夹取', () => {
    const warm = kelvinToHex(2200)
    const cool = kelvinToHex(9000)
    const warmRed = parseInt(warm.slice(1, 3), 16)
    const warmBlue = parseInt(warm.slice(5, 7), 16)
    const coolBlue = parseInt(cool.slice(5, 7), 16)
    expect(warmRed).toBeGreaterThan(warmBlue)
    expect(coolBlue).toBeGreaterThanOrEqual(240)
    expect(kelvinToHex(KELVIN_MIN)).toMatch(/^#[0-9a-f]{6}$/)
    expect(kelvinToHex(KELVIN_MAX)).toMatch(/^#[0-9a-f]{6}$/)
    expect(resolveLightColor({ color: '#ff0000', colorTemperature: 6500 })).not.toBe('#ff0000')
    expect(resolveLightColor({ color: '#ff0000' })).toBe('#ff0000')
  })

  it('IES 预设折算聚光灯参数，非点光/聚光/面光不生效', () => {
    const spot = resolveIesLighting({
      kind: 'spot',
      color: '#ffffff',
      intensity: 10,
      target: [0, 0, 0],
      castShadow: false,
      ies: 'downlight',
    })
    expect(spot?.angle).toBeCloseTo(Math.PI / 5)
    expect(spot?.intensity).toBeGreaterThan(10)

    expect(
      resolveIesLighting({
        kind: 'directional',
        color: '#ffffff',
        intensity: 1,
        target: [0, 0, 0],
        castShadow: false,
        ies: 'spot',
      }),
    ).toBeNull()
  })

  it('灯光链接解析节点子树与集合子树', () => {
    const scene = sceneWith((raw) => {
      raw.collections = [
        { id: ROOM_ID, name: '产品区', parentId: null, visible: true, locked: false },
      ]
      const nodes = raw.nodes as Record<string, unknown>[]
      nodes.push(
        {
          ...structuredClone(LIGHT_NODE),
          light: { ...structuredClone(LIGHT_NODE.light), linkCollectionIds: [ROOM_ID] },
        },
        {
          id: 'n_m4group0001',
          type: 'group',
          name: '产品组',
          parentId: null,
          transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          visible: true,
          locked: false,
          collectionId: ROOM_ID,
        },
        {
          id: 'n_m4child0001',
          type: 'mesh',
          name: '子件',
          parentId: 'n_m4group0001',
          transform: { position: [0, 0.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
          visible: true,
          locked: false,
          geometry: BOX_GEOMETRY,
          materialId: null,
          castShadow: true,
          receiveShadow: true,
        },
      )
    })

    const light = scene.nodes.find((node) => node.id === 'n_m4light0001') as LightSceneNodeV3
    const linked = resolveLinkedNodeIds(scene as unknown as Scene, light.light)
    expect(linked).toContain('n_m4group0001')
    expect(linked).toContain('n_m4child0001')
    expect(sceneExportWarnings(scene as unknown as Scene)).toContain('light_links_not_exported')
  })

  it('面光渲染配置按面积折算，GLB 预检提示降级', () => {
    const scene = sceneWith((raw) => {
      const nodes = raw.nodes as Record<string, unknown>[]
      nodes.push({
        ...structuredClone(LIGHT_NODE),
        light: {
          kind: 'rectArea',
          color: '#ffffff',
          intensity: 4,
          target: [0, 0, 0],
          castShadow: false,
          width: 2,
          height: 1,
        },
      })
    })
    const profile = resolveRenderProfile(scene as unknown as Scene, {})
    const light = profile.lights.find((item) => item.id === 'n_m4light0001')
    expect(light?.kind).toBe('rectArea')
    expect(light?.width).toBe(2)
    expect(sceneExportWarnings(scene as unknown as Scene)).toContain('rect_area_light_downgraded')
  })
})

describe('M4-3 · 渲染质量档', () => {
  const profile: RenderProfile = resolveRenderProfile(sceneFixture() as unknown as Scene, {})

  it('三档预设：AO/软阴影/GI-lite/透射开关', () => {
    expect(resolveRenderQuality('low').postProcessing.enabled).toBe(false)
    expect(resolveRenderQuality('medium').postProcessing.effects[0]?.type).toBe('ssao')
    expect(resolveRenderQuality('high').transmission).toBe(true)
    expect(resolveRenderQuality('low').transmission).toBe(false)
  })

  it('应用到 profile：阴影与后处理按档位覆盖，用户效果保留', () => {
    const low = applyRenderQuality(profile, 'low')
    expect(low.shadows.type).toBe('pcfsoft')
    expect(low.postProcessing.enabled).toBe(false)
    expect(low.environment.environmentIntensity).toBeLessThanOrEqual(
      profile.environment.environmentIntensity,
    )

    const high = applyRenderQuality(profile, 'high')
    expect(high.shadows.type).toBe('vsm')
    expect(high.postProcessing.quality).toBe('high')
    expect(high.environment.environmentIntensity).toBeGreaterThanOrEqual(
      profile.environment.environmentIntensity,
    )

    // GI-lite：环境预设灯强度也随档位放大（有环境灯时）。
    const baseEnv = profile.lights.filter((light) => light.source === 'environment')
    const highEnv = high.lights.filter((light) => light.source === 'environment')
    if (baseEnv.length > 0) {
      expect(highEnv[0]!.intensity).toBeGreaterThan(baseEnv[0]!.intensity)
    }

    const custom: RenderProfile = {
      ...profile,
      postProcessing: {
        version: 1,
        enabled: true,
        quality: 'low',
        effects: [
          {
            type: 'bloom',
            enabled: true,
            intensity: 1,
            luminanceThreshold: 0.9,
            luminanceSmoothing: 0.1,
          },
        ],
      },
    }
    const merged = applyRenderQuality(custom, 'high')
    expect(merged.postProcessing.effects.map((effect) => effect.type)).toEqual(['bloom'])
    expect(merged.postProcessing.quality).toBe('high')
  })

  it('设备建议档位保守降级', () => {
    expect(suggestRenderQualityTier({ mobile: true })).toBe('medium')
    expect(suggestRenderQualityTier({ mobile: true, saveData: true })).toBe('low')
    expect(suggestRenderQualityTier({ softwareRenderer: true })).toBe('low')
    expect(suggestRenderQualityTier({ cores: 2, memoryGb: 2 })).toBe('low')
    expect(suggestRenderQualityTier({ cores: 4, memoryGb: 4 })).toBe('medium')
    expect(suggestRenderQualityTier({ cores: 16, memoryGb: 16 })).toBe('high')
  })
})

describe('M4-1 · 纹理预算与 physical 材质', () => {
  it('按共享路径聚合通道，未知尺寸标记估算并可触发预算/尺寸提示', () => {
    const result = computeTextureBudget(
      {
        mat_a: {
          map: 'textures/a.png',
          normalMap: 'textures/a.png',
          roughnessMap: 'textures/r.png',
        },
        mat_b: { map: 'textures/a.png', emissiveMap: 'textures/e.png' },
      },
      {
        sizes: { 'textures/a.png': { width: 4096, height: 4096, format: 'png' } },
        budgetBytes: 1024,
      },
    )

    const a = result.entries.find((entry) => entry.path === 'textures/a.png')
    expect(a?.channels).toEqual(['map', 'normalMap'])
    expect(a?.estimated).toBe(false)
    expect(result.entries.find((entry) => entry.path === 'textures/r.png')?.estimated).toBe(true)
    expect(result.overBudget).toBe(true)
    expect(result.warnings.map((warning) => warning.code)).toContain('texture_over_budget')
    expect(result.warnings.map((warning) => warning.code)).toContain('texture_dimension_exceeded')
    expect(result.warnings.map((warning) => warning.code)).toContain('texture_size_estimated')
  })

  it('physical 材质：transmission 低档近似，高档真实启用', () => {
    const params = {
      baseColor: '#ffffff',
      metalness: 0,
      roughness: 0.1,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
      map: null,
      normalMap: null,
      roughnessMap: null,
      aoMap: null,
      metalnessMap: null,
      emissiveMap: null,
      alphaMap: null,
      mapRepeat: [1, 1] as [number, number],
      normalScale: [1, 1] as [number, number],
      flatShading: false,
      side: 'double' as const,
      alphaTest: 0,
      transmission: 0.9,
      ior: 1.5,
      clearcoat: 1,
    }

    const approximated = createPhysicalMaterial(params, {}, { transmission: false })
    expect(approximated.transmission).toBe(0)
    expect(approximated.transparent).toBe(true)
    expect(approximated.opacity).toBeLessThan(1)
    expect(approximated.userData.transmissionApproximated).toBe(true)
    expect(approximated.clearcoat).toBe(1)

    const physical = createPhysicalMaterial(params, {}, { transmission: true })
    expect(physical.transmission).toBeCloseTo(0.9)
    expect(physical.userData.transmissionApproximated).toBe(false)
  })

  it('GLB 导出写入 KHR_materials_* 扩展', async () => {
    const scene = sceneWith((raw) => {
      const materials = raw.materials as Record<string, unknown>
      const first = firstMaterialId(raw)
      materials[first] = {
        ...(materials[first] as Record<string, unknown>),
        transmission: 0.9,
        thickness: 0.4,
        ior: 1.5,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        sheen: 0.8,
        sheenColor: '#ffffff',
        iridescence: 0.4,
        anisotropy: 0.5,
      }
      addBox(raw, 'n_m4box000001')
    })

    const result = await exportSceneFile(scene as unknown as Scene, {
      format: 'glb',
      includeLights: false,
      includeCameras: false,
    })
    const json = readGlbJson(result.data)
    const extensions = (json.extensionsUsed ?? []) as string[]
    expect(extensions).toContain('KHR_materials_transmission')
    expect(extensions).toContain('KHR_materials_clearcoat')
    expect(extensions).toContain('KHR_materials_sheen')
    expect(extensions).toContain('KHR_materials_iridescence')
    expect(extensions).toContain('KHR_materials_anisotropy')
  })
})

describe('M4-6 · 编辑器性能规划', () => {
  it('500 节点场景可实例化为 1 个 draw call，选中对象回退普通 Mesh', () => {
    const scene = sceneV3Schema.parse(createLargeSceneFixture(499)) as SceneV3
    const plan = planEditorInstancing(scene as unknown as Scene)
    expect(plan.groups).toHaveLength(1)
    expect(plan.instancedNodeIds).toHaveLength(499)

    const stats = estimateDrawCalls(scene as unknown as Scene, plan)
    expect(stats.baseline).toBe(499)
    expect(stats.drawCalls).toBe(1)

    const selected = new Set([plan.instancedNodeIds[0]!])
    const withSelection = planEditorInstancing(scene as unknown as Scene, { selectedIds: selected })
    expect(withSelection.instancedNodeIds).toHaveLength(498)
    expect(withSelection.instancedNodeIds).not.toContain(plan.instancedNodeIds[0])
  })

  it('拆解容器本身与其子树退出实例化', () => {
    const raw = createLargeSceneFixture(5)
    const nodes = raw.nodes as Record<string, unknown>[]
    const containerId = 'n_explodegrp1'
    nodes.push({
      id: containerId,
      type: 'group',
      name: '拆解组',
      parentId: null,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      visible: true,
      locked: false,
      explode: { mode: 'radial' },
    })
    for (const id of ['n_fx000003', 'n_fx000004']) {
      const mesh = nodes.find((item) => item.id === id)!
      mesh.parentId = containerId
    }
    const directExplode = nodes.find((item) => item.id === 'n_fx000002')!
    directExplode.explode = { mode: 'axis' }

    const scene = sceneV3Schema.parse(raw) as SceneV3
    const plan = planEditorInstancing(scene as unknown as Scene)
    expect([...plan.instancedNodeIds].sort()).toEqual(['n_fx000000', 'n_fx000001'])
    expect(plan.instancedNodeIds).not.toContain('n_fx000002')
    expect(plan.instancedNodeIds).not.toContain('n_fx000003')
    expect(plan.instancedNodeIds).not.toContain('n_fx000004')
  })

  it('编辑中的网格不实例化；LOD 仅覆盖程序化曲面', () => {
    const scene = sceneV3Schema.parse(createLargeSceneFixture(3)) as SceneV3
    const first = scene.nodes.find((node) => node.type === 'mesh')!
    const plan = planEditorInstancing(scene as unknown as Scene, { editingNodeId: first.id })
    expect(plan.instancedNodeIds).toHaveLength(2)
    expect(lodEligibleNodeIds(scene as unknown as Scene)).toEqual([])
  })
})
