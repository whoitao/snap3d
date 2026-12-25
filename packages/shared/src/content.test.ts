import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PROJECT_TYPE_CONFIG,
  assetGeometrySchema,
  assetPresetListQuerySchema,
  collectAssetCategoryOptions,
  createAssetPresetBodySchema,
  createProjectTypeBodySchema,
  environmentConfigSchema,
  fitCylinderWallOpenings,
  fitWallOpenings,
  fitWedgeOpenings,
  fitTrapezoidWallOpenings,
  cylinderWallArcLength,
  validateCylinderWallOpenings,
  validateWallOpenings,
  validateWedgeOpenings,
  validateTrapezoidWallOpenings,
  materialParamsSchema,
  projectTypeConfigSchema,
  updateAssetPresetBodySchema,
  type WallOpening,
} from './content'

describe('M4 内容配置契约', () => {
  it('空项目类型配置补全默认值', () => {
    const config = projectTypeConfigSchema.parse({})

    expect(config).toEqual(DEFAULT_PROJECT_TYPE_CONFIG)
    expect(config.exportDefaults.format).toBe('glb')
    expect(config.sceneLimits.maxNodes).toBe(2000)
  })

  it('非法配置被拒绝并定位到字段', () => {
    const parsed = projectTypeConfigSchema.safeParse({
      exportDefaults: { format: 'usdz' },
      sceneLimits: { maxShadowLights: 12 },
    })

    expect(parsed.success).toBe(false)
    if (parsed.success) return

    const paths = parsed.error.issues.map((issue) => issue.path.join('.'))
    expect(paths).toContain('exportDefaults.format')
    expect(paths).toContain('sceneLimits.maxShadowLights')
  })

  it('创建项目类型只需 code 与 name，其余走默认值', () => {
    const parsed = createProjectTypeBodySchema.safeParse({
      code: 'appliance',
      name: '家电展示',
    })

    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    expect(parsed.data.unit).toBe('m')
    expect(parsed.data.config.assetCategories).toEqual([])
    expect(parsed.data.defaultScene).toEqual({})
  })

  it('创建项目类型时返回 config 字段级错误', () => {
    const parsed = createProjectTypeBodySchema.safeParse({
      code: 'appliance',
      name: '家电展示',
      config: { exportDefaults: { format: 'usdz' } },
    })

    expect(parsed.success).toBe(false)
    if (parsed.success) return

    const paths = parsed.error.issues.map((issue) => issue.path.join('.'))
    expect(paths).toContain('config.exportDefaults.format')
  })

  it('材质参数超出范围被拒绝', () => {
    const parsed = materialParamsSchema.safeParse({ metalness: 1.4, roughness: -0.1 })

    expect(parsed.success).toBe(false)
    if (parsed.success) return

    const paths = parsed.error.issues.map((issue) => issue.path.join('.'))
    expect(paths).toContain('metalness')
    expect(paths).toContain('roughness')
  })

  it('环境配置至少需要一盏灯', () => {
    const parsed = environmentConfigSchema.safeParse({ lights: [] })

    expect(parsed.success).toBe(false)
    if (parsed.success) return
    expect(parsed.error.issues[0]?.path.join('.')).toBe('lights')
  })

  it('环境预设的渲染扩展字段可选，旧数据保持缺省', () => {
    const legacy = environmentConfigSchema.safeParse({ lights: [{ kind: 'ambient' }] })
    expect(legacy.success).toBe(true)
    if (!legacy.success) return
    expect(legacy.data.shadows).toBeUndefined()
    expect(legacy.data.groundSize).toBeUndefined()
    expect(legacy.data.background.intensity).toBeUndefined()

    const extended = environmentConfigSchema.safeParse({
      background: {
        type: 'color',
        color: '#000000',
        from: '#000000',
        to: '#000000',
        intensity: 1.5,
      },
      shadows: { enabled: false, mapSize: 2048 },
      groundSize: 80,
      environmentMap: null,
      fog: { enabled: true },
      lights: [{ kind: 'point' }],
    })
    expect(extended.success).toBe(true)
    if (!extended.success) return
    expect(extended.data.shadows?.mapSize).toBe(2048)
    expect(extended.data.background.intensity).toBe(1.5)
    expect(extended.data.fog).toMatchObject({ enabled: true, type: 'linear' })

    const invalid = environmentConfigSchema.safeParse({
      background: { intensity: 9 },
      shadows: { mapSize: 999 },
      lights: [{ kind: 'ambient' }],
    })
    expect(invalid.success).toBe(false)
  })

  it('组合素材校验父节点与环', () => {
    const parsed = assetGeometrySchema.safeParse({
      kind: 'composite',
      nodes: [
        { id: 'n_a', name: 'A', parentId: 'n_b', type: 'group' },
        { id: 'n_b', name: 'B', parentId: 'n_a', type: 'group' },
      ],
    })

    expect(parsed.success).toBe(false)
    if (parsed.success) return

    const paths = parsed.error.issues.map((issue) => issue.path.join('.'))
    expect(paths.some((path) => path.startsWith('nodes.'))).toBe(true)
    expect(parsed.error.issues.some((issue) => issue.message === '父子关系不能形成环')).toBe(true)
  })
})

describe('素材分类筛选', () => {
  const projectTypes = [
    {
      id: 'type-appliance',
      config: {
        assetCategories: [
          { key: 'appliance', name: '家电' },
          { key: 'fixture', name: '固定件' },
        ],
      },
    },
    {
      id: 'type-interior',
      config: {
        assetCategories: [
          { key: 'furniture', name: '家具' },
          // 同一 key 在不同项目类型里重复，只保留首次出现的名称
          { key: 'appliance', name: '电器' },
        ],
      },
    },
  ]

  it('默认汇总所有项目类型的分类并去重', () => {
    expect(collectAssetCategoryOptions(projectTypes)).toEqual([
      { key: 'appliance', name: '家电' },
      { key: 'fixture', name: '固定件' },
      { key: 'furniture', name: '家具' },
    ])
  })

  it('指定项目类型时只返回该类型的分类', () => {
    expect(collectAssetCategoryOptions(projectTypes, 'type-interior')).toEqual([
      { key: 'furniture', name: '家具' },
      { key: 'appliance', name: '电器' },
    ])
    expect(collectAssetCategoryOptions(projectTypes, 'missing')).toEqual([])
  })

  it('C1.4 素材族：列表可按 familyKey 过滤、创建缺省为 null、变体参数必须是对象', () => {
    const query = assetPresetListQuerySchema.safeParse({ familyKey: '  sofa-modern  ' })
    expect(query.success).toBe(true)
    if (query.success) expect(query.data.familyKey).toBe('sofa-modern')

    const create = createAssetPresetBodySchema.safeParse({
      key: 'sofa-modern-3s',
      category: 'furniture',
      name: '现代沙发 3 座',
      kind: 'primitive',
      geometry: { kind: 'primitive', shape: 'box', params: {} },
      familyKey: ' sofa-modern ',
      variantParams: { seats: 3, fabric: 'linen' },
    })
    expect(create.success).toBe(true)
    if (create.success) {
      expect(create.data.familyKey).toBe('sofa-modern')
      expect(create.data.variantParams).toEqual({ seats: 3, fabric: 'linen' })
    }

    const defaults = createAssetPresetBodySchema.parse({
      key: 'chair-plain',
      category: 'furniture',
      name: '椅子',
      kind: 'primitive',
      geometry: { kind: 'primitive', shape: 'box', params: {} },
    })
    expect(defaults.familyKey).toBeNull()
    expect(defaults.variantParams).toEqual({})

    const arrayParams = createAssetPresetBodySchema.safeParse({
      key: 'chair-bad',
      category: 'furniture',
      name: '椅子',
      kind: 'primitive',
      geometry: { kind: 'primitive', shape: 'box', params: {} },
      variantParams: [1, 2],
    })
    expect(arrayParams.success).toBe(false)

    const update = updateAssetPresetBodySchema.safeParse({
      familyKey: null,
      variantParams: { seats: 2 },
    })
    expect(update.success).toBe(true)
  })

  it('C1.8 素材标签只允许小写 domain:value', () => {
    const base = {
      key: 'washer-front',
      category: 'appliance',
      name: '前开门洗衣机',
      kind: 'primitive' as const,
      geometry: { kind: 'primitive' as const, shape: 'box' as const, params: {} },
    }

    const ok = createAssetPresetBodySchema.safeParse({
      ...base,
      tags: ['appliance:washer', 'material:metal'],
    })
    expect(ok.success).toBe(true)
    if (ok.success) expect(ok.data.tags).toEqual(['appliance:washer', 'material:metal'])

    for (const tag of ['Appliance:Washer', 'washer', 'a b:c', ':value']) {
      const parsed = createAssetPresetBodySchema.safeParse({ ...base, tags: [tag] })
      expect(parsed.success).toBe(false)
    }

    const update = updateAssetPresetBodySchema.safeParse({ tags: ['color:white'] })
    expect(update.success).toBe(true)
  })

  it('素材列表查询支持 category 与现有条件组合', () => {
    const parsed = assetPresetListQuerySchema.safeParse({
      page: '2',
      limit: '20',
      q: '洗',
      projectTypeId: '5b0f8a52-3c1e-4f0e-9f9a-6f7a2b1c0d3e',
      category: ' appliance ',
      status: 'active',
      reviewStatus: 'pending',
    })

    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    expect(parsed.data.category).toBe('appliance')
    expect(parsed.data.projectTypeId).toBe('5b0f8a52-3c1e-4f0e-9f9a-6f7a2b1c0d3e')
    expect(parsed.data.reviewStatus).toBe('pending')
  })
})

describe('墙体洞口兜底', () => {
  const windowAt = (x: number, y: number, width = 1, height = 1): WallOpening => ({
    id: `w_${x}`,
    kind: 'window',
    shape: 'rect',
    x,
    y,
    width,
    height,
  })

  it('越界的洞口被收进墙体并保持合法', () => {
    const [opening] = fitWallOpenings(4, 3, [windowAt(0.1, 2.8)])
    expect(opening).toMatchObject({ x: 0.55, y: 1.95, width: 1, height: 1 })
  })

  it('门洞贴地，拱形按可用高度收窄宽度', () => {
    const door: WallOpening = {
      id: 'door',
      kind: 'door',
      shape: 'arch',
      x: 2,
      y: 0.5,
      width: 2.4,
      height: 1,
    }
    const [opening] = fitWallOpenings(4, 3, [door])
    expect(opening).toMatchObject({ x: 2, y: 0, width: 2, height: 1 })
  })

  it('每面墙最多 18 个洞口', () => {
    const many = Array.from({ length: 18 }, (_, index) =>
      windowAt(0.2 + index * 0.15, 1, 0.05, 0.5),
    )
    expect(validateWallOpenings(4, 3, many).some((issue) => issue.code === 'too_many')).toBe(false)
    expect(
      validateWallOpenings(4, 3, [...many, windowAt(3.95, 1, 0.05, 0.5)]).some(
        (issue) => issue.code === 'too_many',
      ),
    ).toBe(true)
  })

  it('三角墙洞口必须落在三角形斜面内', () => {
    // 4×3 的山墙：x=2 处可用高度 3，x=0.5 处只有 0.75
    const center = windowAt(2, 1, 0.6, 0.8)
    expect(validateWedgeOpenings(4, 3, [center])).toHaveLength(0)

    const nearEdge = windowAt(0.5, 1, 0.6, 0.8)
    expect(
      validateWedgeOpenings(4, 3, [nearEdge]).some((issue) => issue.code === 'out_of_bounds'),
    ).toBe(true)
  })

  it('三角墙洞口只支持窗，兜底会压到斜面内并丢弃门洞', () => {
    const door: WallOpening = { ...windowAt(2, 0, 0.6, 1.4), kind: 'door' }
    expect(
      validateWedgeOpenings(4, 3, [door]).some((issue) => issue.code === 'door_unsupported'),
    ).toBe(true)
    expect(fitWedgeOpenings(4, 3, [door])).toHaveLength(0)

    const tall = windowAt(1.2, 0.2, 0.6, 2.4)
    const [fitted] = fitWedgeOpenings(4, 3, [tall])
    expect(fitted).toBeDefined()
    // x=1.2 处可用 1.8，减去 5cm 边距后洞口顶部不超过 1.75
    expect(fitted!.y + fitted!.height).toBeLessThanOrEqual(1.75)
  })

  it('梯形墙洞口必须落在左右斜边以内', () => {
    // 底宽 4、左 90° 垂直、右 60°、高 3：左半边可用满高，右斜边在 x=3.6 处只剩 0.69
    const profile = { width: 4, leftAngle: 90, rightAngle: 60, height: 3 }
    const center = windowAt(2, 1, 0.6, 0.8)
    expect(validateTrapezoidWallOpenings(profile, [center])).toHaveLength(0)

    // 左侧垂直边不限制高度：贴着左边也能开窗
    const nearLeft = windowAt(0.35, 1, 0.4, 0.6)
    expect(validateTrapezoidWallOpenings(profile, [nearLeft])).toHaveLength(0)

    const nearRight = windowAt(3.6, 0.3, 0.3, 0.4)
    expect(
      validateTrapezoidWallOpenings(profile, [nearRight]).some(
        (issue) => issue.code === 'out_of_bounds',
      ),
    ).toBe(true)
  })

  it('梯形墙洞口只支持窗，兜底压到斜边内并丢弃门洞', () => {
    const profile = { width: 4, leftAngle: 90, rightAngle: 60, height: 3 }
    const door: WallOpening = { ...windowAt(2, 0, 0.6, 1.4), kind: 'door' }
    expect(
      validateTrapezoidWallOpenings(profile, [door]).some(
        (issue) => issue.code === 'door_unsupported',
      ),
    ).toBe(true)
    expect(fitTrapezoidWallOpenings(profile, [door])).toHaveLength(0)

    const tall = windowAt(3.4, 0.2, 0.4, 2.6)
    const [fitted] = fitTrapezoidWallOpenings(profile, [tall])
    expect(fitted).toBeDefined()
    // 洞口右边缘 3.6 处可用高度 0.693，再减 5 cm 边距
    expect(fitted!.y + fitted!.height).toBeCloseTo(0.643, 3)
  })

  it('圆柱墙洞口按展开弧长校验：半径与弧角决定可用周长', () => {
    // r=2、360°：弧长 4π ≈ 12.57，接缝两侧各留 5cm
    const full = { radius: 2, arcAngle: 360, height: 3 }
    expect(cylinderWallArcLength(full)).toBeCloseTo(4 * Math.PI, 6)
    expect(validateCylinderWallOpenings(full, [windowAt(6, 1, 0.8, 0.8)])).toHaveLength(0)

    // 贴到弧长末端（只剩 10cm）时越界
    const seam = windowAt(4 * Math.PI - 0.1, 1, 0.8, 0.8)
    expect(
      validateCylinderWallOpenings(full, [seam]).some((issue) => issue.code === 'out_of_bounds'),
    ).toBe(true)
  })

  it('圆柱墙支持落地门洞，弧形墙按弧长收紧并兜底', () => {
    const door: WallOpening = {
      id: 'door',
      kind: 'door',
      shape: 'rect',
      x: 2.6,
      y: 0,
      width: 1,
      height: 2,
    }
    const full = { radius: 2, arcAngle: 360, height: 3 }
    expect(validateCylinderWallOpenings(full, [door])).toHaveLength(0)

    // 90° 弧 → 弧长 π ≈ 3.14，同一个门洞落到弧外
    const quarter = { radius: 2, arcAngle: 90, height: 3 }
    expect(cylinderWallArcLength(quarter)).toBeCloseTo(Math.PI, 6)
    expect(
      validateCylinderWallOpenings(quarter, [door]).some((issue) => issue.code === 'out_of_bounds'),
    ).toBe(true)

    const [fitted] = fitCylinderWallOpenings(quarter, [{ ...door, x: 5 }])
    expect(fitted).toBeDefined()
    expect(fitted!.y).toBe(0)
    expect(fitted!.x).toBeLessThanOrEqual(Math.PI - 0.05 - 1 / 2 + 1e-6)
  })

  it('圆形窗洞高度跟随直径，并同时受墙宽与墙高限制', () => {
    const circle: WallOpening = { ...windowAt(2, 0.9), shape: 'circle', width: 5, height: 0.4 }
    const [opening] = fitWallOpenings(4, 3, [circle])
    expect(opening).toMatchObject({ shape: 'circle', x: 2, y: 0.05, width: 2.9, height: 2.9 })
  })

  it('圆形洞口按直径校验边界，存储的高度不影响判定', () => {
    const circle: WallOpening = { ...windowAt(2, 0.9), shape: 'circle', width: 1, height: 5 }
    expect(validateWallOpenings(4, 3, [circle])).toHaveLength(0)
  })

  it('圆形不支持门洞：校验提示，兜底降级为矩形', () => {
    const door: WallOpening = { ...windowAt(2, 0), kind: 'door', shape: 'circle' }
    expect(validateWallOpenings(4, 3, [door]).some((issue) => issue.code === 'circle_door')).toBe(
      true,
    )
    const [fitted] = fitWallOpenings(4, 3, [door])
    expect(fitted?.shape).toBe('rect')
  })

  it('门洞可做到通高，不再强制留过梁', () => {
    const door: WallOpening = {
      id: 'door',
      kind: 'door',
      shape: 'rect',
      x: 2,
      y: 0,
      width: 1,
      height: 5,
    }
    const [opening] = fitWallOpenings(4, 3, [door])
    expect(opening).toMatchObject({ x: 2, y: 0, width: 1, height: 3 })
  })

  it('放不下的重叠洞口被丢弃，数量不超过上限', () => {
    const openings = fitWallOpenings(4, 3, [windowAt(1, 1), windowAt(1, 1), windowAt(3, 1)])
    expect(openings).toHaveLength(2)
    expect(
      fitWallOpenings(
        4,
        3,
        Array.from({ length: 12 }, (_, i) => windowAt(0.6 + i * 0.01, 1)),
      ).length,
    ).toBeLessThanOrEqual(8)
  })

  it('墙体过小或放不下时返回空列表', () => {
    expect(fitWallOpenings(0.3, 0.15, [windowAt(0.15, 0.05, 0.1, 0.1)])).toEqual([])
    expect(fitWallOpenings(4, 0.19, [windowAt(2, 0.05, 1, 0.1)])).toEqual([])
  })
})
