import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PROJECT_TYPE_CONFIG,
  assetGeometrySchema,
  assetPresetListQuerySchema,
  collectAssetCategoryOptions,
  createProjectTypeBodySchema,
  environmentConfigSchema,
  materialParamsSchema,
  projectTypeConfigSchema,
} from './content'

describe('M4 内容配置契约', () => {
  it('空项目类型配置补全默认值', () => {
    const config = projectTypeConfigSchema.parse({})

    expect(config).toEqual(DEFAULT_PROJECT_TYPE_CONFIG)
    expect(config.exportDefaults.format).toBe('glb')
    expect(config.sceneLimits.maxNodes).toBe(500)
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
