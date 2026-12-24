import { validateBytes } from 'gltf-validator'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createClipSceneFixture } from './__fixtures__/scenes'
import { computeSceneBudget } from './budget'
import {
  clipGeometry,
  collectBooleanOperandIds,
  evaluateSceneMeshes,
  evaluateSceneTriangleStats,
  type EvaluatedMesh,
} from './modifiers'
import { sceneV3Schema, type MeshSceneNodeV3, type SceneV3 } from './schema-v3'
import { buildSceneGroup, exportSceneFile } from './three'

function clipScene(): SceneV3 {
  return sceneV3Schema.parse(createClipSceneFixture())
}

function meshScene(scene: SceneV3, id: string): MeshSceneNodeV3 {
  const node = scene.nodes.find((item) => item.id === id)
  if (!node || node.type !== 'mesh') throw new Error(`mesh not found: ${id}`)
  return node
}

function positionCount(result: EvaluatedMesh | undefined): number {
  return result?.geometry.getAttribute('position')?.count ?? 0
}

function readGlbJson(data: Uint8Array): Record<string, unknown> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const jsonLength = view.getUint32(12, true)
  const json = new TextDecoder().decode(data.subarray(20, 20 + jsonLength))
  return JSON.parse(json) as Record<string, unknown>
}

function areaOf(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position')
  if (!position) return 0
  const index = geometry.index
  const count = index ? index.count : position.count
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const ab = new THREE.Vector3()
  const ac = new THREE.Vector3()
  let area = 0
  for (let offset = 0; offset < count; offset += 3) {
    a.fromBufferAttribute(position, index ? index.getX(offset) : offset)
    b.fromBufferAttribute(position, index ? index.getX(offset + 1) : offset + 1)
    c.fromBufferAttribute(position, index ? index.getX(offset + 2) : offset + 2)
    ab.subVectors(b, a)
    ac.subVectors(c, a)
    area += ab.cross(ac).length() / 2
  }
  return area
}

function boundsOf(geometry: THREE.BufferGeometry) {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box) throw new Error('geometry has no bounds')
  return {
    min: [box.min.x, box.min.y, box.min.z] as const,
    max: [box.max.x, box.max.y, box.max.z] as const,
  }
}

function expectBounds(
  actual: ReturnType<typeof boundsOf>,
  min: readonly [number, number, number],
  max: readonly [number, number, number],
): void {
  for (let axis = 0; axis < 3; axis += 1) {
    expect(actual.min[axis]).toBeCloseTo(min[axis]!, 4)
    expect(actual.max[axis]).toBeCloseTo(max[axis]!, 4)
  }
}

describe('clip 修改器 · Schema', () => {
  it('裁剪夹具通过 v3 Schema，keep 缺省为 inside', () => {
    const scene = clipScene()
    const target = meshScene(scene, 'n_clip_target')
    expect(target.modifiers?.[0]).toMatchObject({
      type: 'clip',
      keep: 'inside',
      operandNodeId: 'n_clip_operand',
    })
  })

  it('拒绝自引用、缺失操作数、循环引用与超上限', () => {
    const self = createClipSceneFixture()
    const selfTarget = (self.nodes as Record<string, unknown>[]).find(
      (node) => node.id === 'n_clip_target',
    )!
    ;(selfTarget.modifiers as Record<string, unknown>[])[0] = {
      id: 'mod_clip',
      type: 'clip',
      enabled: true,
      keep: 'inside',
      operandNodeId: 'n_clip_target',
    }
    expect(() => sceneV3Schema.parse(self)).toThrow(/裁剪操作数不能是自身/)

    const missing = createClipSceneFixture()
    const missingTarget = (missing.nodes as Record<string, unknown>[]).find(
      (node) => node.id === 'n_clip_target',
    )!
    ;(missingTarget.modifiers as Record<string, unknown>[])[0] = {
      id: 'mod_clip',
      type: 'clip',
      enabled: true,
      keep: 'inside',
      operandNodeId: 'n_not_exists',
    }
    expect(() => sceneV3Schema.parse(missing)).toThrow(/裁剪操作数不存在/)

    const cycle = createClipSceneFixture()
    const cycleNodes = cycle.nodes as Record<string, unknown>[]
    const cycleOperand = cycleNodes.find((node) => node.id === 'n_clip_operand')!
    cycleOperand.modifiers = [
      {
        id: 'mod_back',
        type: 'clip',
        enabled: true,
        keep: 'outside',
        operandNodeId: 'n_clip_target',
      },
    ]
    expect(() => sceneV3Schema.parse(cycle)).toThrow(/循环/)

    const tooMany = createClipSceneFixture()
    const tooManyTarget = (tooMany.nodes as Record<string, unknown>[]).find(
      (node) => node.id === 'n_clip_target',
    )!
    tooManyTarget.modifiers = Array.from({ length: 5 }, (_, index) => ({
      id: `mod_clip_${index}`,
      type: 'clip',
      enabled: true,
      keep: 'inside',
      operandNodeId: 'n_clip_operand',
    }))
    expect(() => sceneV3Schema.parse(tooMany)).toThrow(/最多 4 个裁剪修改器/)
  })
})

describe('clip 修改器 · 几何裁剪', () => {
  const bounds = {
    min: [-1, -3, -1] as [number, number, number],
    max: [1, 3, 1] as [number, number, number],
  }

  it('inside/outside 面积守恒，盒外不产生重叠面', () => {
    const box = new THREE.BoxGeometry(4, 4, 4)
    const relative = new THREE.Matrix4().makeTranslation(0.5, 0, 0)
    const inside = clipGeometry(box, bounds, relative, 'inside')
    const outside = clipGeometry(box, bounds, relative, 'outside')
    expect(inside).not.toBeNull()
    expect(outside).not.toBeNull()

    const insideArea = areaOf(inside!)
    const outsideArea = areaOf(outside!)
    expect(insideArea).toBeCloseTo(8, 5)
    expect(insideArea + outsideArea).toBeCloseTo(96, 5)
    expectBounds(boundsOf(inside!), [-0.5, -2, -1], [1.5, 2, 1])

    const position = outside!.getAttribute('position')
    expect(position).toBeDefined()
    for (let offset = 0; offset < position.count; offset += 3) {
      const x = (position.getX(offset) + position.getX(offset + 1) + position.getX(offset + 2)) / 3
      const y = (position.getY(offset) + position.getY(offset + 1) + position.getY(offset + 2)) / 3
      const z = (position.getZ(offset) + position.getZ(offset + 1) + position.getZ(offset + 2)) / 3
      const strictlyInside =
        x > -0.5 + 1e-4 &&
        x < 1.5 - 1e-4 &&
        y > -3 + 1e-4 &&
        y < 3 - 1e-4 &&
        z > -1 + 1e-4 &&
        z < 1 - 1e-4
      expect(strictlyInside).toBe(false)
    }
    box.dispose()
    inside!.dispose()
    outside!.dispose()
  })

  it('旋转 OBB 裁剪面积守恒，法线与 UV 有限', () => {
    const box = new THREE.BoxGeometry(4, 4, 4)
    const relative = new THREE.Matrix4().makeRotationY(Math.PI / 4)
    const inside = clipGeometry(box, bounds, relative, 'inside')
    const outside = clipGeometry(box, bounds, relative, 'outside')
    expect(inside).not.toBeNull()
    expect(outside).not.toBeNull()

    const insideArea = areaOf(inside!)
    expect(insideArea).toBeGreaterThan(0)
    expect(insideArea).toBeLessThan(96)
    expect(insideArea + areaOf(outside!)).toBeCloseTo(96, 4)

    for (const geometry of [inside!, outside!]) {
      const normal = geometry.getAttribute('normal')
      const uv = geometry.getAttribute('uv')
      expect(normal).toBeDefined()
      expect(uv).toBeDefined()
      for (let index = 0; index < normal.count; index += 1) {
        expect(Number.isFinite(normal.getX(index))).toBe(true)
        expect(Number.isFinite(normal.getY(index))).toBe(true)
        expect(Number.isFinite(normal.getZ(index))).toBe(true)
        expect(Number.isFinite(uv.getX(index))).toBe(true)
        expect(Number.isFinite(uv.getY(index))).toBe(true)
      }
    }
    box.dispose()
    inside!.dispose()
    outside!.dispose()
  })

  it('非均匀缩放的操作数按真实范围裁剪', () => {
    const box = new THREE.BoxGeometry(4, 4, 4)
    const relative = new THREE.Matrix4().makeScale(0.5, 1, 1)
    const inside = clipGeometry(box, bounds, relative, 'inside')
    const outside = clipGeometry(box, bounds, relative, 'outside')
    expect(inside).not.toBeNull()
    expect(outside).not.toBeNull()
    expect(areaOf(inside!)).toBeCloseTo(4, 5)
    expect(areaOf(inside!) + areaOf(outside!)).toBeCloseTo(96, 5)
    expectBounds(boundsOf(inside!), [-0.5, -2, -1], [0.5, 2, 1])
    box.dispose()
    inside!.dispose()
    outside!.dispose()
  })

  it('完全在盒外/盒内时返回空几何或完整几何', () => {
    const box = new THREE.BoxGeometry(4, 4, 4)
    const identity = new THREE.Matrix4()

    const farInside = clipGeometry(
      box,
      { min: [10, 10, 10], max: [11, 11, 11] },
      identity,
      'inside',
    )
    expect(farInside).not.toBeNull()
    expect(farInside!.getAttribute('position')).toBeUndefined()
    const farOutside = clipGeometry(
      box,
      { min: [10, 10, 10], max: [11, 11, 11] },
      identity,
      'outside',
    )
    expect(farOutside).not.toBeNull()
    expect(areaOf(farOutside!)).toBeCloseTo(96, 5)

    const hugeInside = clipGeometry(
      box,
      { min: [-10, -10, -10], max: [10, 10, 10] },
      identity,
      'inside',
    )
    expect(hugeInside).not.toBeNull()
    expect(areaOf(hugeInside!)).toBeCloseTo(96, 5)
    const hugeOutside = clipGeometry(
      box,
      { min: [-10, -10, -10], max: [10, 10, 10] },
      identity,
      'outside',
    )
    expect(hugeOutside).not.toBeNull()
    expect(hugeOutside!.getAttribute('position')).toBeUndefined()

    box.dispose()
    farInside!.dispose()
    farOutside!.dispose()
    hugeInside!.dispose()
    hugeOutside!.dispose()
  })
})

describe('clip 修改器 · 求值与系统联动', () => {
  it('按操作数 OBB 保留盒内部分，操作数隐藏且缓存键随变换变化', async () => {
    const scene = clipScene()
    const results = await evaluateSceneMeshes(scene)
    const target = results.get('n_clip_target')
    expect(target?.issues).toEqual([])
    expect(target?.operandIds).toEqual(['n_clip_operand'])
    expect(positionCount(target)).toBeGreaterThan(0)
    expectBounds(boundsOf(target!.geometry), [-1, -2, -1], [1, 2, 1])
    expect(collectBooleanOperandIds(scene).has('n_clip_operand')).toBe(true)

    const firstKey = target!.cacheKey
    meshScene(scene, 'n_clip_operand').transform.position = [0.5, 2, 0]
    const moved = await evaluateSceneMeshes(scene)
    const movedTarget = moved.get('n_clip_target')
    expect(movedTarget?.issues).toEqual([])
    expectBounds(boundsOf(movedTarget!.geometry), [-0.5, -2, -1], [1.5, 2, 1])
    expect(movedTarget!.cacheKey).not.toBe(firstKey)
  })

  it('outside 保留盒外部分，禁用裁剪时保持原几何', async () => {
    const scene = clipScene()
    meshScene(scene, 'n_clip_target').modifiers = [
      {
        id: 'mod_clip',
        type: 'clip',
        enabled: true,
        keep: 'outside',
        operandNodeId: 'n_clip_operand',
      },
    ]
    const results = await evaluateSceneMeshes(scene)
    const target = results.get('n_clip_target')
    expect(target?.issues).toEqual([])
    expect(positionCount(target)).toBeGreaterThan(0)
    expectBounds(boundsOf(target!.geometry), [-2, -2, -2], [2, 2, 2])
    expect(areaOf(target!.geometry)).toBeCloseTo(88, 4)

    const disabledScene = clipScene()
    meshScene(disabledScene, 'n_clip_target').modifiers = [
      {
        id: 'mod_clip',
        type: 'clip',
        enabled: false,
        keep: 'inside',
        operandNodeId: 'n_clip_operand',
      },
    ]
    const disabled = await evaluateSceneMeshes(disabledScene)
    const disabledTarget = disabled.get('n_clip_target')
    expect(disabledTarget?.issues).toEqual([])
    expectBounds(boundsOf(disabledTarget!.geometry), [-2, -2, -2], [2, 2, 2])
  })

  it('操作数缺失时保留上一层几何并记录 missing_operand', async () => {
    const scene = clipScene()
    meshScene(scene, 'n_clip_target').modifiers = [
      {
        id: 'mod_missing',
        type: 'clip',
        enabled: true,
        keep: 'inside',
        operandNodeId: 'n_not_exists',
      },
    ]
    const results = await evaluateSceneMeshes(scene)
    const target = results.get('n_clip_target')
    expect(target?.issues[0]?.code).toBe('missing_operand')
    expect(positionCount(target)).toBe(24)
    expectBounds(boundsOf(target!.geometry), [-2, -2, -2], [2, 2, 2])
  })

  it('裁剪修改器计入预算排除与求值统计', async () => {
    const scene = clipScene()
    const stats = await evaluateSceneTriangleStats(scene)
    expect(stats.hiddenNodeIds).toContain('n_clip_operand')
    expect(stats.triangles.n_clip_target ?? 0).toBeGreaterThan(0)

    const estimated = computeSceneBudget(scene as never, {
      measureBytes: false,
    })
    expect(estimated.breakdown.some((node) => node.id === 'n_clip_operand')).toBe(false)
    expect(estimated.totals.triangles).toBe(Math.ceil(12 * 1.5))

    const exact = computeSceneBudget(scene as never, {
      measureBytes: false,
      collectBreakdown: false,
      evaluation: stats,
    })
    expect(exact.totals.triangles).toBe(stats.triangles.n_clip_target)
  })

  it('构建分组与 GLB 导出都隐藏操作数，且 GLB 通过 gltf-validator', async () => {
    const scene = clipScene()
    const group = await buildSceneGroup(scene as unknown as Parameters<typeof buildSceneGroup>[0])
    let meshCount = 0
    group.group.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) meshCount += 1
    })
    expect(meshCount).toBe(1)
    group.dispose()

    const result = await exportSceneFile(
      scene as unknown as Parameters<typeof exportSceneFile>[0],
      { format: 'glb', failOnModifierIssue: true },
    )
    const report = await validateBytes(result.data, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors, JSON.stringify(report.issues.messages)).toBe(0)
    const json = readGlbJson(result.data)
    expect((json.meshes as unknown[]).length).toBe(1)
  })
})
