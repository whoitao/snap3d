import { describe, expect, it } from 'vitest'

import {
  DEFAULT_SCENE_RENDERING,
  SCENE_SCHEMA_VERSION,
  downgradeScene,
  migrateScene,
  normalizeScene,
  parseScene,
  sceneLegacySchema,
} from './index'
import { SCENE_V1_FULL } from './__fixtures__/scene-v1'

function cloneFixture(): Record<string, unknown> {
  return structuredClone(SCENE_V1_FULL)
}

describe('A1 场景迁移：v1 → v2', () => {
  it('测试样本本身是合法的 v1 场景（覆盖全部节点类型与形状）', () => {
    const parsed = sceneLegacySchema.safeParse(SCENE_V1_FULL)
    if (!parsed.success) {
      throw new Error(`fixture 不是合法 v1：${JSON.stringify(parsed.error.issues.slice(0, 3))}`)
    }

    const types = new Set(parsed.data.nodes.map((node) => node.type))
    expect(types).toEqual(new Set(['group', 'mesh', 'light', 'camera']))

    const shapes = new Set(
      parsed.data.nodes.flatMap((node) => (node.type === 'mesh' ? [node.geometry.shape] : [])),
    )
    expect(shapes.size).toBe(9)

    const lightKinds = new Set(
      parsed.data.nodes.flatMap((node) => (node.type === 'light' ? [node.light.kind] : [])),
    )
    expect(lightKinds.size).toBe(5)
  })

  it('升级只增加 schemaVersion 与 rendering，其余字段逐一保留', () => {
    const result = migrateScene(SCENE_V1_FULL)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.migrated).toBe(true)
    expect(result.fromVersion).toBe(1)
    expect(result.toVersion).toBe(SCENE_SCHEMA_VERSION)
    expect(result.scene.schemaVersion).toBe(2)
    expect(result.scene.rendering).toEqual(DEFAULT_SCENE_RENDERING)
    expect(result.warnings).toEqual([])

    for (const key of [
      'meta',
      'projectType',
      'units',
      'environment',
      'materials',
      'nodes',
      'editor',
    ]) {
      expect(result.scene[key]).toEqual(SCENE_V1_FULL[key])
    }

    // 入参不被修改
    expect(SCENE_V1_FULL.schemaVersion).toBe(1)
    expect('rendering' in SCENE_V1_FULL).toBe(false)
  })

  it('parseScene 对 v1 入参透明升级并通过 v2 校验', () => {
    const parsed = parseScene(SCENE_V1_FULL)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    expect(parsed.data.schemaVersion).toBe(2)
    expect(parsed.data.rendering).toEqual(DEFAULT_SCENE_RENDERING)
    expect(parsed.migrated).toBe(true)
    expect(parsed.warnings).toEqual([])
  })

  it('缺少 schemaVersion 的历史场景按 v1 升级并记录 ASSUMED_V1', () => {
    const legacy = cloneFixture()
    delete legacy.schemaVersion

    const result = migrateScene(legacy)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.migrated).toBe(true)
    expect(result.warnings.map((warning) => warning.code)).toEqual(['ASSUMED_V1'])

    const parsed = parseScene(legacy)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.migrated).toBe(true)
    expect(parsed.warnings[0]?.code).toBe('ASSUMED_V1')
  })

  it('迁移幂等：对 v2 再迁移输出逐字节一致且 migrated=false', () => {
    const first = migrateScene(SCENE_V1_FULL)
    expect(first.ok).toBe(true)
    if (!first.ok) return

    const second = migrateScene(first.scene)
    expect(second.ok).toBe(true)
    if (!second.ok) return

    expect(second.migrated).toBe(false)
    expect(second.warnings).toEqual([])
    expect(JSON.stringify(second.scene)).toBe(JSON.stringify(first.scene))

    // 对原始 v1 连续迁移两次，结果也完全一致
    const again = migrateScene(SCENE_V1_FULL)
    expect(again.ok).toBe(true)
    if (!again.ok) return
    expect(JSON.stringify(again.scene)).toBe(JSON.stringify(first.scene))
  })

  it('v2 场景缺少 rendering 时由 schema 默认值补齐', () => {
    const upgraded = migrateScene(SCENE_V1_FULL)
    expect(upgraded.ok).toBe(true)
    if (!upgraded.ok) return

    const withoutRendering = cloneFixture()
    withoutRendering.schemaVersion = 2
    // 模拟只有版本号、没有渲染扩展位的半升级数据
    const parsed = parseScene(withoutRendering)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.data.rendering).toEqual(DEFAULT_SCENE_RENDERING)
    expect(parsed.migrated).toBe(false)
  })
})

describe('A1 场景迁移：v2 → v1 降级', () => {
  it('默认 rendering 降级无损，输出可通过 v1 校验且与原始样本相等', () => {
    const upgraded = migrateScene(SCENE_V1_FULL)
    expect(upgraded.ok).toBe(true)
    if (!upgraded.ok) return

    const downgraded = downgradeScene(upgraded.scene)
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return

    expect(downgraded.downgraded).toBe(true)
    expect(downgraded.toVersion).toBe(1)
    expect(downgraded.warnings).toEqual([])
    expect('rendering' in downgraded.scene).toBe(false)
    expect(sceneLegacySchema.safeParse(downgraded.scene).success).toBe(true)
    expect(downgraded.scene).toEqual(SCENE_V1_FULL)
  })

  it('改过的 rendering 降级时丢弃并产出 RENDERING_DROPPED', () => {
    const upgraded = migrateScene(SCENE_V1_FULL)
    expect(upgraded.ok).toBe(true)
    if (!upgraded.ok) return

    const customised = {
      ...upgraded.scene,
      rendering: {
        version: 1,
        shadows: { enabled: false, mapSize: 2048 },
        ground: { enabled: false, color: '#000000', size: 50 },
      },
    }

    const downgraded = downgradeScene(customised)
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return

    expect(downgraded.warnings.map((warning) => warning.code)).toEqual(['RENDERING_DROPPED'])
    expect('rendering' in downgraded.scene).toBe(false)
    expect(sceneLegacySchema.safeParse(downgraded.scene).success).toBe(true)
  })

  it('其他 v2 专有顶层字段降级时丢弃并产出 FIELD_DROPPED', () => {
    const upgraded = migrateScene(SCENE_V1_FULL)
    expect(upgraded.ok).toBe(true)
    if (!upgraded.ok) return

    const withFutureField = { ...upgraded.scene, futureFlag: true }
    const downgraded = downgradeScene(withFutureField)
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return

    expect(downgraded.warnings).toEqual([
      expect.objectContaining({ code: 'FIELD_DROPPED', path: 'futureFlag' }),
    ])
    expect('futureFlag' in downgraded.scene).toBe(false)
  })

  it('对 v1 调用降级是原样返回，不产生告警', () => {
    const downgraded = downgradeScene(SCENE_V1_FULL)
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return

    expect(downgraded.downgraded).toBe(false)
    expect(downgraded.warnings).toEqual([])
    expect(downgraded.scene).toEqual(SCENE_V1_FULL)
  })
})

describe('A1 场景迁移：边界样本', () => {
  it('非对象输入被拒绝', () => {
    for (const value of [null, undefined, 42, 'scene', []]) {
      const result = migrateScene(value)
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.reason).toBe('not_object')
    }
  })

  it('非法版本号被拒绝', () => {
    for (const value of ['2', 0, -1, 1.5, Number.NaN]) {
      const result = migrateScene({ schemaVersion: value, nodes: [] })
      expect(result.ok).toBe(false)
      if (result.ok) continue
      expect(result.reason).toBe('invalid_version')
    }
  })

  it('未来版本不被静默降级，parseScene 返回明确 issue', () => {
    const future = { ...cloneFixture(), schemaVersion: 3 }
    const migrated = migrateScene(future)
    expect(migrated.ok).toBe(false)
    if (!migrated.ok) expect(migrated.reason).toBe('unsupported_version')

    const parsed = parseScene(future)
    expect(parsed.success).toBe(false)
    if (parsed.success) return
    expect(parsed.issues[0]?.path).toEqual(['schemaVersion'])
    expect(parsed.issues[0]?.message).toContain('不支持')
  })

  it('未知节点类型：迁移保留原始数据，校验阶段报错', () => {
    const scene = cloneFixture()
    const nodes = scene.nodes as Record<string, unknown>[]
    nodes.push({
      id: 'n_sprite00001',
      type: 'sprite',
      name: '精灵',
      parentId: null,
      transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      visible: true,
      locked: false,
    })

    const migrated = migrateScene(scene)
    expect(migrated.ok).toBe(true)
    if (!migrated.ok) return
    expect((migrated.scene.nodes as unknown[]).length).toBe((nodes as unknown[]).length)

    const parsed = parseScene(scene)
    expect(parsed.success).toBe(false)
    if (parsed.success) return
    expect(parsed.issues.some((issue) => issue.path[0] === 'nodes')).toBe(true)
  })

  it('超范围值：迁移不抛错，校验给出字段级 issue', () => {
    const environment = SCENE_V1_FULL.environment as Record<string, unknown>
    const bad = {
      ...cloneFixture(),
      environment: { ...environment, exposure: 99 },
    }

    const migrated = migrateScene(bad)
    expect(migrated.ok).toBe(true)

    const parsed = parseScene(bad)
    expect(parsed.success).toBe(false)
    if (parsed.success) return
    expect(
      parsed.issues.some(
        (issue) => issue.path[0] === 'environment' && issue.path.includes('exposure'),
      ),
    ).toBe(true)
  })

  it('缺字段的极简场景经 normalizeScene 修复为完整 v2', () => {
    const scene = normalizeScene({ schemaVersion: 1, nodes: [] })

    expect(scene.schemaVersion).toBe(2)
    expect(scene.rendering).toEqual(DEFAULT_SCENE_RENDERING)
    expect(scene.nodes.some((node) => node.type === 'camera')).toBe(true)
  })
})
