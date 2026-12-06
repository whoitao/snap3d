import {
  DEFAULT_MATERIAL_PARAMS,
  assetGeometrySchema,
  computeAssetMetrics,
  type AssetGeometry,
} from '@snap3d/shared'
import { composeSceneV3, computeSceneBudget, DEFAULT_SCENE_V3_PRESENTATION } from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import { B3_APPLIANCE_ASSETS } from './b3-appliance'
import { B3_GENERIC_ASSETS, B3_GENERIC_CATEGORY_TARGETS } from './b3-generic'
import { B3_INDUSTRIAL_ASSETS, B3_INDUSTRIAL_CATEGORY_TARGETS } from './b3-industrial'
import { B3_INTERIOR_ASSETS } from './b3-interior'
import { B3_LOCALES, type B3AssetSeed } from './b3-shared'
import { B3_TEMPLATE_LIMITS, createB3TemplateScene } from './b3-template-scene'
import { B3_TEMPLATE_CATEGORY_TARGETS, B3_TEMPLATE_SEEDS } from './b3-templates'

const ALL: B3AssetSeed[] = [
  ...B3_INDUSTRIAL_ASSETS,
  ...B3_APPLIANCE_ASSETS,
  ...B3_INTERIOR_ASSETS,
  ...B3_GENERIC_ASSETS,
]

const TYPE_LIMITS = {
  industrial: 300_000,
  appliance: 200_000,
  interior: 300_000,
  generic: 300_000,
} as const

function categoryCount(assets: B3AssetSeed[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const asset of assets) counts[asset.category] = (counts[asset.category] ?? 0) + 1
  return counts
}

function bboxSize(geometry: AssetGeometry): [number, number, number] {
  return computeAssetMetrics(geometry, DEFAULT_MATERIAL_PARAMS).bbox.size
}

function find(key: string): B3AssetSeed {
  const asset = ALL.find((item) => item.key === key)
  if (!asset) throw new Error(`missing ${key}`)
  return asset
}

describe('B3 内容清单', () => {
  it('素材总量 109 = 工业 48 + 家电 28 + 空间 27 + 通用 6', () => {
    expect(B3_INDUSTRIAL_ASSETS).toHaveLength(48)
    expect(B3_APPLIANCE_ASSETS).toHaveLength(28)
    expect(B3_INTERIOR_ASSETS).toHaveLength(27)
    expect(B3_GENERIC_ASSETS).toHaveLength(6)
    expect(ALL).toHaveLength(109)
  })

  it('分类数量与目标一致', () => {
    expect(categoryCount(B3_INDUSTRIAL_ASSETS)).toEqual({ ...B3_INDUSTRIAL_CATEGORY_TARGETS })
    expect(categoryCount(B3_APPLIANCE_ASSETS)).toEqual({
      body: 7,
      door: 5,
      parts: 10,
      controls: 6,
    })
    expect(categoryCount(B3_INTERIOR_ASSETS)).toEqual({
      floor: 1,
      furniture: 3,
      decor: 7,
      lighting: 6,
      appliance: 5,
      outdoor: 5,
    })
    expect(categoryCount(B3_GENERIC_ASSETS)).toEqual({ ...B3_GENERIC_CATEGORY_TARGETS })
  })

  it('key 唯一、前缀与类型一致、排序号在类型内唯一', () => {
    const keys = new Set<string>()
    const sortOrders = new Map<string, Set<number>>()
    for (const asset of ALL) {
      expect(keys.has(asset.key)).toBe(false)
      keys.add(asset.key)
      expect(asset.key.startsWith(`${asset.projectType}.`)).toBe(true)
      const set = sortOrders.get(asset.projectType) ?? new Set<number>()
      expect(set.has(asset.sortOrder)).toBe(false)
      set.add(asset.sortOrder)
      sortOrders.set(asset.projectType, set)
    }
  })

  it('每个素材 14 种语言名称齐全', () => {
    for (const asset of ALL) {
      for (const locale of B3_LOCALES) {
        expect(asset.name[locale]?.trim().length, `${asset.key} ${locale}`).toBeGreaterThan(0)
      }
      expect(Object.keys(asset.name).sort()).toEqual([...B3_LOCALES].sort())
    }
  })

  it('全部几何通过 assetGeometrySchema 且指标可计算', () => {
    for (const asset of ALL) {
      const parsed = assetGeometrySchema.safeParse(asset.geometry)
      if (!parsed.success) {
        throw new Error(`${asset.key}: ${parsed.error.issues[0]?.message ?? 'schema 失败'}`)
      }
      const meta = computeAssetMetrics(asset.geometry, DEFAULT_MATERIAL_PARAMS)
      expect(meta.metrics.triangles, asset.key).toBeGreaterThan(0)
      expect(meta.metrics.triangles, asset.key).toBeLessThanOrEqual(TYPE_LIMITS[asset.projectType])
      expect(meta.bbox.size.every((value) => Number.isFinite(value) && value >= 0)).toBe(true)
    }
  })

  it('数值验收：齿轮模数/齿数、中心距、型材长度、轴承规格', () => {
    expect(bboxSize(find('industrial.transmission.spur-gear.m2-z20').geometry)).toEqual([
      44, 10, 44,
    ])
    expect(bboxSize(find('industrial.transmission.spur-gear.m2-z40').geometry)).toEqual([
      84, 10, 84,
    ])

    const gearPair = find('industrial.transmission.gear-pair.m2-z20-z40').geometry
    expect(gearPair.kind).toBe('composite')
    if (gearPair.kind !== 'composite') return
    const gears = gearPair.nodes.filter(
      (node) => node.geometry?.kind === 'procedural' && node.geometry.shape === 'involuteGear',
    )
    expect(gears).toHaveLength(2)
    const positions = gears.map((node) => node.transform.position[0]).sort((a, b) => a - b)
    expect(Math.abs(positions[1] - positions[0])).toBeCloseTo(0.06, 6)

    const profile4040 = find('industrial.profiles.4040-l1500').geometry
    expect(profile4040.kind).toBe('procedural')
    if (profile4040.kind !== 'procedural') return
    expect(profile4040.params).toMatchObject({ size: 40, length: 1500 })
    expect(bboxSize(profile4040)).toEqual([40, 1500, 40])

    expect(bboxSize(find('industrial.bearings.608').geometry)).toEqual([22, 7, 22])
    expect(bboxSize(find('industrial.bearings.6204').geometry)).toEqual([47, 14, 47])
  })

  it('轴承 10 行带 CC0 授权标记与程序化兜底说明', () => {
    const bearings = B3_INDUSTRIAL_ASSETS.filter((asset) => asset.category === 'bearings')
    expect(bearings).toHaveLength(10)
    for (const asset of bearings) {
      expect(asset.variantParams).toMatchObject({ license: 'CC0-1.0' })
      expect(String(asset.variantParams.licenseNote)).toContain('procedural fallback')
    }
  })
})

describe('B3 模板清单', () => {
  it('11 套模板按类型分布为 generic 1 / industrial 3 / appliance 3 / interior 4', () => {
    expect(B3_TEMPLATE_SEEDS).toHaveLength(11)
    const counts: Record<string, number> = {}
    for (const seed of B3_TEMPLATE_SEEDS) {
      counts[seed.projectType] = (counts[seed.projectType] ?? 0) + 1
    }
    expect(counts).toEqual({ ...B3_TEMPLATE_CATEGORY_TARGETS })
    const keys = new Set(B3_TEMPLATE_SEEDS.map((seed) => seed.key))
    expect(keys.size).toBe(11)
    for (const seed of B3_TEMPLATE_SEEDS) {
      for (const locale of B3_LOCALES) {
        expect(seed.name[locale]?.trim().length, `${seed.key} ${locale}`).toBeGreaterThan(0)
      }
    }
  })

  it.each(B3_TEMPLATE_SEEDS.map((seed) => [seed.key, seed] as const))(
    '%s 可 compose v3 且不超预算',
    (_key, seed) => {
      const scene = createB3TemplateScene(seed.kind)
      const limits = B3_TEMPLATE_LIMITS[seed.projectType]
      const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION, {
        maxNodes: limits.maxNodes,
        maxShadowLights: limits.maxShadowLights,
      })
      expect(composed.success).toBe(true)
      const budget = computeSceneBudget(scene, { limits: { maxTriangles: limits.maxTriangles } })
      expect(budget.ok).toBe(true)
      expect(scene.projectType).toBe(seed.projectType === 'generic' ? 'generic' : seed.projectType)
    },
  )

  it('B3 工业模板不再含占位节点', () => {
    for (const kind of ['industrial-gearbox', 'industrial-profile'] as const) {
      const scene = createB3TemplateScene(kind)
      expect(scene.nodes.some((node) => node.name.includes('占位'))).toBe(false)
    }
  })
})
