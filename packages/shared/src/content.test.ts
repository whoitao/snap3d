import { describe, expect, it } from 'vitest'

import {
  DEFAULT_PROJECT_TYPE_CONFIG,
  assetGeometrySchema,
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
