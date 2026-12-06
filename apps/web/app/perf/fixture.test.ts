import { geometryCacheKey, planStaticRender, type MeshSceneNode } from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import { buildPerfFixture } from './fixture'

function meshItems(fixture: ReturnType<typeof buildPerfFixture>) {
  return fixture.scene.nodes
    .filter((node): node is MeshSceneNode => node.type === 'mesh')
    .map((node) => ({
      node,
      geometryKey: geometryCacheKey(node.geometry, { preview: false }),
      transparent: false,
      batchable: true,
    }))
}

describe('buildPerfFixture', () => {
  it('shared 模式所有网格共用同一几何 key，规划为单个实例化组', () => {
    const fixture = buildPerfFixture(50, { geometryMode: 'shared' })
    const keys = new Set(meshItems(fixture).map((item) => item.geometryKey))
    expect(keys.size).toBe(1)

    const plan = planStaticRender(meshItems(fixture))
    expect(plan.instanced).toHaveLength(1)
    expect(plan.instanced[0]?.items).toHaveLength(fixture.meshCount)
    expect(plan.batches).toHaveLength(0)
  })

  it('unique 模式几何 key 各不相同，关闭实例化后落入单个静态合批组', () => {
    const fixture = buildPerfFixture(50, { geometryMode: 'unique' })
    const items = meshItems(fixture)
    expect(new Set(items.map((item) => item.geometryKey)).size).toBe(fixture.meshCount)

    const plan = planStaticRender(items)
    expect(plan.instanced).toHaveLength(0)
    expect(plan.batches).toHaveLength(1)
    expect(plan.batches[0]?.items).toHaveLength(fixture.meshCount)
  })

  it('两种模式的三角面/节点数量一致，差异只在几何 key', () => {
    const shared = buildPerfFixture(200, { geometryMode: 'shared' })
    const unique = buildPerfFixture(200, { geometryMode: 'unique' })
    expect(unique.meshCount).toBe(shared.meshCount)
    expect(unique.nodeCount).toBe(shared.nodeCount)
    expect(unique.triangles).toBe(shared.triangles)
    expect(unique.geometryMode).toBe('unique')
  })
})
