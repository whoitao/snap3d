import { readFileSync } from 'node:fs'

import * as THREE from 'three'
import { BoxGeometry } from 'three'
import { validateBytes } from 'gltf-validator'
import { describe, expect, it } from 'vitest'

import { createSceneV3Fixture, FIXTURE_MATERIAL_ID } from './__fixtures__/scenes'
import { computeSceneBudget } from './budget'
import {
  bufferGeometryFromEditableMesh,
  buildEditableTopology,
  editableMeshFromBufferGeometry,
  type EditableMesh,
} from './editable-mesh'
import { parseModelFile } from './importers'
import {
  bevelEditableEdges,
  extrudeEditableFaces,
  insetEditableFaces,
  mergeEditableVertices,
  separateEditableFaces,
  subdivideEditableFaces,
  transformEditableVertices,
} from './mesh-edit'
import { evaluateSceneMeshes, evaluateSceneTriangleStats } from './modifiers'
import { sceneV3Schema, type MeshSceneNodeV3, type SceneV3 } from './schema-v3'
import { exportSceneFile } from './three'

// GLTFLoader 解析 GLB 时会派发 ProgressEvent；Node 测试环境没有该全局。
if (typeof globalThis.ProgressEvent === 'undefined') {
  class NodeProgressEvent extends Event {
    readonly lengthComputable: boolean
    readonly loaded: number
    readonly total: number

    constructor(
      type: string,
      init: { lengthComputable?: boolean; loaded?: number; total?: number } = {},
    ) {
      super(type)
      this.lengthComputable = init.lengthComputable ?? false
      this.loaded = init.loaded ?? 0
      this.total = init.total ?? 0
    }
  }
  Object.assign(globalThis, { ProgressEvent: NodeProgressEvent })
}

function fixtureBytes(fileName: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`./__fixtures__/${fileName}`, import.meta.url)))
}

/** 索引全部落在顶点范围内，避免修补后出现越界面。 */
function invalidIndexCount(mesh: EditableMesh): number {
  const vertexCount = mesh.positions.length / 3
  let invalid = 0
  for (const index of mesh.indices) {
    if (!Number.isInteger(index) || index < 0 || index >= vertexCount) invalid += 1
  }
  return invalid
}

function readGlbJson(data: Uint8Array): Record<string, unknown> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const length = view.getUint32(12, true)
  const json = new TextDecoder().decode(data.subarray(20, 20 + length))
  return JSON.parse(json) as Record<string, unknown>
}

function baseScene(): Record<string, unknown> {
  return structuredClone(createSceneV3Fixture())
}

function firstMesh(scene: Record<string, unknown>): Record<string, unknown> {
  const nodes = scene.nodes as Record<string, unknown>[]
  const existing = nodes.find((node) => node.type === 'mesh')
  if (existing) return existing
  const mesh = {
    id: 'n_m3_box000001',
    type: 'mesh',
    name: 'M3 盒子',
    parentId: null,
    transform: {
      position: [0, 0.5, 0],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    visible: true,
    locked: false,
    geometry: {
      kind: 'primitive',
      shape: 'box',
      params: { width: 1, height: 1, depth: 1 },
    },
    materialId: FIXTURE_MATERIAL_ID,
    castShadow: true,
    receiveShadow: true,
  }
  nodes.push(mesh)
  return mesh
}

function customBox(): Record<string, unknown> {
  const mesh = editableMeshFromBufferGeometry(new BoxGeometry(1, 1, 1))
  return {
    kind: 'custom',
    positions: Array.from(mesh.positions),
    indices: Array.from(mesh.indices),
    uvs: mesh.uvs ? Array.from(mesh.uvs) : undefined,
    normals: mesh.normals ? Array.from(mesh.normals) : undefined,
    source: { kind: 'primitive', label: 'box' },
  }
}

function sceneWithGeometry(
  geometry: Record<string, unknown>,
  options: Record<string, unknown> = {},
): SceneV3 {
  const scene = baseScene()
  const node = firstMesh(scene)
  node.geometry = geometry
  Object.assign(node, options)
  return sceneV3Schema.parse(scene)
}

function mesh(scene: SceneV3): MeshSceneNodeV3 {
  const node = scene.nodes.find((item) => item.type === 'mesh')
  if (!node || node.type !== 'mesh') throw new Error('missing mesh')
  return node
}

describe('M3-1/M3-4 · EditableMesh 与 custom 几何', () => {
  it('5k 面网格可往返且 UV/面材质不丢', () => {
    const source = new THREE.BufferGeometry()
    const columns = 72
    const rows = 72
    const positions: number[] = []
    const uvs: number[] = []
    const indices: number[] = []
    for (let row = 0; row <= rows; row += 1) {
      for (let column = 0; column <= columns; column += 1) {
        positions.push(column / columns, 0, row / rows)
        uvs.push(column / columns, row / rows)
      }
    }
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const a = row * (columns + 1) + column
        const b = a + 1
        const c = a + columns + 1
        const d = c + 1
        indices.push(a, c, b, b, c, d)
      }
    }
    source.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    source.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    source.setIndex(indices)
    source.addGroup(0, indices.length / 2, 0)
    source.addGroup(indices.length / 2, indices.length / 2, 1)

    const mesh = editableMeshFromBufferGeometry(source)
    expect(mesh.indices.length / 3).toBe(columns * rows * 2)
    const roundTrip = bufferGeometryFromEditableMesh(mesh)
    expect(roundTrip.getAttribute('uv').count).toBe(mesh.positions.length / 3)
    expect(roundTrip.groups.map((group) => group.materialIndex)).toEqual([0, 1])

    const topology = buildEditableTopology(mesh)
    expect(topology.edges.length).toBeGreaterThan(mesh.indices.length / 2)
  })

  it('custom 几何保存/解析/求值保持面级材质', async () => {
    const slots = ['mat_wood00000001', 'mat_metal0000001']
    const scene = sceneWithGeometry(customBox(), {
      materialSlots: slots,
      faceSlots: [0, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1, 0],
    })
    const materials = scene.materials as Record<string, Record<string, unknown>>
    materials[slots[1]!] = { ...(materials[FIXTURE_MATERIAL_ID] ?? {}), name: '金属' }
    const parsed = sceneV3Schema.parse(scene)
    const evaluated = await evaluateSceneMeshes(parsed)
    const result = evaluated.get(mesh(parsed).id)!
    expect(result.geometry.groups.length).toBeGreaterThan(1)
    expect(evaluated.values().next().value?.geometry.groups[0]?.materialIndex).toBe(0)

    const stats = await evaluateSceneTriangleStats(parsed)
    const budget = computeSceneBudget(parsed as never, {
      measureBytes: false,
      evaluation: stats,
    })
    expect(budget.totals.triangles).toBe(12)
  })

  it('拒绝超出顶点范围的自定义索引', () => {
    const geometry = customBox()
    ;(geometry.indices as number[])[0] = 999
    expect(() => sceneWithGeometry(geometry)).toThrow(/超出顶点范围/)
  })
})

describe('M3-3 · 拓扑操作', () => {
  const box = editableMeshFromBufferGeometry(new BoxGeometry(1, 1, 1))

  it('挤出/内插/细分增加面数并保留有效索引', () => {
    const extruded = extrudeEditableFaces(box, [0], 0.2)
    expect(extruded.indices.length / 3).toBe(18)
    const inset = insetEditableFaces(box, [0], 0.05)
    expect(inset.indices.length / 3).toBe(18)
    const subdivided = subdivideEditableFaces(box, [0], 2, true)
    expect(subdivided.indices.length / 3).toBe(27)
  })

  it('边倒角、合并、分离与元素变换可用于单 mesh', () => {
    const topology = buildEditableTopology(box)
    const edge = topology.edges.findIndex((item) => item.faces.length === 2)
    const bevel = bevelEditableEdges(box, [edge], 0.02, 1)
    expect(bevel.skippedEdges).toEqual([])
    expect(bevel.mesh.indices.length / 3).toBe(16)

    const merged = mergeEditableVertices(box, 1e-4)
    expect(merged.indices.length / 3).toBe(12)

    const separated = separateEditableFaces(box, [0, 1])
    expect(separated.kept.indices.length / 3).toBe(10)
    expect(separated.separated.indices.length / 3).toBe(2)

    const moved = transformEditableVertices(box, new Set([0, 1, 2]), {
      apply: (position) => [position[0] + 0.1, position[1], position[2]],
    })
    expect(moved.positions[0]).toBeCloseTo(box.positions[0]! + 0.1)
  })

  it('超过 20k 三角面时拒绝创建可编辑网格', () => {
    const geometry = new THREE.BufferGeometry()
    const count = 20_001
    geometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(new Float32Array(count * 9), 3),
    )
    expect(() => editableMeshFromBufferGeometry(geometry)).toThrow(/最多 20000/)
  })
})

describe('M3-6 · 扩展修改器', () => {
  function boxScene(modifier: Record<string, unknown>): SceneV3 {
    const scene = baseScene()
    const node = firstMesh(scene)
    node.geometry = {
      kind: 'primitive',
      shape: 'box',
      params: { width: 0.5, height: 0.5, depth: 0.5 },
    }
    node.modifiers = [{ id: 'mod_m3', enabled: true, ...modifier }]
    return sceneV3Schema.parse(scene)
  }

  it('Mirror/Array/Solidify/Subdivision 求值成功且面数增加', async () => {
    for (const [type, expectedMinimum] of [
      ['mirror', 24],
      ['array', 24],
      ['solidify', 24],
      ['subdivision', 48],
    ] as const) {
      const scene =
        type === 'mirror'
          ? boxScene({ type, axis: 'x', merge: true, mergeThreshold: 0.001 })
          : type === 'array'
            ? boxScene({ type, count: 2, offset: [0.6, 0, 0], relative: false })
            : type === 'solidify'
              ? boxScene({ type, thickness: 0.02, offset: 0 })
              : boxScene({ type, levels: 1, mode: 'smooth' })
      const evaluated = await evaluateSceneMeshes(scene)
      const result = evaluated.get(mesh(scene).id)!
      expect(result.issues).toEqual([])
      expect(result.geometry.getAttribute('position').count).toBeGreaterThan(expectedMinimum - 1)
    }
  })
})

describe('M3-5 · 面级材质', () => {
  it('faceSlots 生成连续 group，渲染材质数组可复用', async () => {
    const slots = ['mat_wood00000001', 'mat_metal0000001']
    const scene = sceneWithGeometry(customBox(), {
      materialSlots: slots,
      faceSlots: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    })
    const materials = scene.materials as Record<string, Record<string, unknown>>
    materials[slots[1]!] = { ...(materials[FIXTURE_MATERIAL_ID] ?? {}), name: '金属' }
    const evaluated = await evaluateSceneMeshes(sceneV3Schema.parse(scene))
    const geometry = evaluated.get(mesh(scene).id)!.geometry
    expect(geometry.groups.length).toBe(2)
    expect(geometry.groups.filter((group) => group.materialIndex === 1)).toHaveLength(1)
    expect(geometry.groups.find((group) => group.materialIndex === 1)?.count).toBe(18)
  })

  it('面级材质 GLB 通过校验并生成两个材质', async () => {
    const slots = ['mat_wood00000001', 'mat_metal0000001']
    const scene = sceneWithGeometry(customBox(), {
      materialSlots: slots,
      faceSlots: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1],
    })
    const materials = scene.materials as Record<string, Record<string, unknown>>
    materials[slots[1]!] = { ...(materials[FIXTURE_MATERIAL_ID] ?? {}), name: '金属' }
    const parsed = sceneV3Schema.parse(scene)
    const result = await exportSceneFile(parsed as never, {
      format: 'glb',
      failOnModifierIssue: true,
    })
    const report = await validateBytes(result.data, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors, JSON.stringify(report.issues.messages)).toBe(0)
    const json = readGlbJson(result.data)
    expect((json.meshes as Array<{ primitives?: unknown[] }>)[0]?.primitives?.length).toBe(2)
    expect((json.materials as unknown[]).length).toBe(2)
  })
})

describe('M3-8 · G3 端到端：5k 面 GLB 修补与导出', () => {
  it('导入 5000 三角面 GLB 并完成六项拓扑操作', async () => {
    const template = await parseModelFile(fixtureBytes('edit-mesh-5k.glb'), 'glb')
    expect(template.triangleCount).toBe(5000)
    const source = template.meshes[0]!.geometry
    expect(source.getAttribute('uv')).toBeDefined()

    const loaded = editableMeshFromBufferGeometry(source)
    expect(loaded.indices.length / 3).toBe(5000)
    expect(invalidIndexCount(loaded)).toBe(0)

    const topology = buildEditableTopology(loaded)
    expect(topology.edges.length).toBeGreaterThan(7000)

    // 1. 挤出（0.2 m）
    const extruded = extrudeEditableFaces(loaded, [0], 0.2)
    expect(extruded.indices.length / 3).toBeGreaterThan(5000)
    expect(invalidIndexCount(extruded)).toBe(0)

    // 2. 内插（0.05 m）
    const inset = insetEditableFaces(loaded, [0], 0.05)
    expect(inset.indices.length / 3).toBeGreaterThan(5000)
    expect(invalidIndexCount(inset)).toBe(0)

    // 3. 边倒角（2 mm）
    const edge = topology.edges.findIndex((item) => item.faces.length === 2)
    expect(edge).toBeGreaterThanOrEqual(0)
    const bevel = bevelEditableEdges(loaded, [edge], 0.002, 1)
    expect(bevel.skippedEdges).toEqual([])
    expect(bevel.mesh.indices.length / 3).toBeGreaterThan(5000)
    expect(invalidIndexCount(bevel.mesh)).toBe(0)

    // 4. 按距离合并：球体经 GLB 往返后顶点应已焊接，面数不增。
    const merged = mergeEditableVertices(loaded, 1e-4)
    expect(merged.indices.length / 3).toBeLessThanOrEqual(5000)
    expect(invalidIndexCount(merged)).toBe(0)

    // 5. 分离选中面：保留部分与分离部分面数守恒。
    const separated = separateEditableFaces(loaded, [0, 1])
    expect(separated.kept.indices.length / 3).toBe(4998)
    expect(separated.separated.indices.length / 3).toBe(2)
    expect(invalidIndexCount(separated.separated)).toBe(0)

    // 6. 细分选中面。
    const subdivided = subdivideEditableFaces(loaded, [0], 2, true)
    expect(subdivided.indices.length / 3).toBeGreaterThan(5000)
    expect(invalidIndexCount(subdivided)).toBe(0)
  })

  it('修补后的 custom 几何可保存并导出通过校验的 GLB', async () => {
    const template = await parseModelFile(fixtureBytes('edit-mesh-5k.glb'), 'glb')
    const loaded = editableMeshFromBufferGeometry(template.meshes[0]!.geometry)
    const patched = extrudeEditableFaces(loaded, [0], 0.2)
    const geometry = {
      kind: 'custom',
      positions: Array.from(patched.positions),
      indices: Array.from(patched.indices),
      uvs: patched.uvs ? Array.from(patched.uvs) : undefined,
      normals: patched.normals ? Array.from(patched.normals) : undefined,
      source: { kind: 'model', label: 'edit-mesh-5k' },
    }
    const scene = sceneWithGeometry(geometry)
    const parsed = sceneV3Schema.parse(scene)
    const evaluated = await evaluateSceneMeshes(parsed)
    expect(evaluated.get(mesh(parsed).id)!.issues).toEqual([])

    const result = await exportSceneFile(parsed as never, {
      format: 'glb',
      failOnModifierIssue: true,
    })
    const report = await validateBytes(result.data, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors, JSON.stringify(report.issues.messages)).toBe(0)
    const json = readGlbJson(result.data) as {
      accessors?: Array<{ type: string }>
      meshes?: Array<{ primitives?: Array<{ attributes?: Record<string, number> }> }>
    }
    const attributes = json.meshes?.[0]?.primitives?.[0]?.attributes ?? {}
    expect(attributes.TEXCOORD_0).toBeGreaterThanOrEqual(0)
    expect(attributes.NORMAL).toBeGreaterThanOrEqual(0)
  })

  it('参数化对象（primitive/procedural/sweep/model）求值无回归', async () => {
    const modelGeometry = new BoxGeometry(1, 1, 1)
    const cases: Array<{
      label: string
      geometry: Record<string, unknown>
      expectedTriangles?: number
      resolveModel?: () => Promise<THREE.BufferGeometry>
    }> = [
      {
        label: 'primitive',
        geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
        expectedTriangles: 12,
      },
      {
        label: 'procedural',
        geometry: {
          kind: 'procedural',
          shape: 'surfaceOfRevolution',
          profile: 'vase',
          params: { radius: 0.5, height: 1, radialSegments: 12, heightSegments: 8 },
        },
      },
      {
        label: 'sweep',
        geometry: {
          kind: 'sweep',
          shape: 'sweep',
          points: [
            [-0.15, 0, 0],
            [0, 0.06, 0],
            [0.15, 0, 0],
          ],
          radius: 0.01,
          radialSegments: 8,
          tubularSegments: 48,
          curve: 'catmullrom',
          closed: false,
        },
      },
      {
        label: 'model',
        geometry: {
          kind: 'model',
          modelId: '0b7a5f0e-4c4f-4f7a-9d0e-6a1f2b3c4d5e',
          meshKey: 'mesh_0',
        },
        expectedTriangles: 12,
        resolveModel: async () => modelGeometry,
      },
    ]

    for (const item of cases) {
      const scene = sceneWithGeometry(item.geometry)
      const evaluated = await evaluateSceneMeshes(
        scene,
        item.resolveModel ? { resolveModel: item.resolveModel } : {},
      )
      const result = evaluated.get(mesh(scene).id)!
      expect(result.issues, item.label).toEqual([])
      const geometry = result.geometry
      const triangles = geometry.index
        ? geometry.index.count / 3
        : geometry.getAttribute('position').count / 3
      expect(triangles, item.label).toBeGreaterThan(0)
      if (item.expectedTriangles !== undefined) {
        expect(triangles, item.label).toBe(item.expectedTriangles)
      }
    }
  })
})
