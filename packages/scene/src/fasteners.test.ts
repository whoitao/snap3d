import { computeAssetMetrics } from '@snap3d/shared'
import { validateBytes } from 'gltf-validator'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createDefaultScene } from './defaults'
import { createProceduralGeometryObject } from './procedural'
import { exportSceneToGlb } from './three'
import { composeSceneV3, DEFAULT_SCENE_V3_PRESENTATION } from './v3-presentation'
import { createIndustrialTemplateScene, type IndustrialTemplateVariant } from './templates'
import type { ProceduralGeometry, Scene, SceneNode } from './index'

const M8_BOLT: Extract<ProceduralGeometry, { shape: 'threadedFastener' }> = {
  kind: 'procedural',
  shape: 'threadedFastener',
  partType: 'bolt',
  headType: 'hex',
  threadGrade: 'L1',
  params: {
    diameter: 0.008,
    pitch: 0.00125,
    length: 0.03,
    threadLength: 0.022,
    radialSegments: 24,
    segmentsPerTurn: 8,
  },
}

const M8_SET_SCREW: Extract<ProceduralGeometry, { shape: 'threadedFastener' }> = {
  kind: 'procedural',
  shape: 'threadedFastener',
  partType: 'setScrew',
  headType: 'set',
  threadGrade: 'L1',
  params: {
    diameter: 0.008,
    pitch: 0.00125,
    length: 0.012,
    threadLength: 0.012,
    radialSegments: 24,
    segmentsPerTurn: 8,
  },
}

interface GlbJson {
  accessors?: Array<{ type?: string; min?: number[]; max?: number[] }>
}

/** 读取 GLB 的 JSON chunk（12 字节头 + 8 字节 chunk 头）。 */
function readGlbJson(glb: Uint8Array): GlbJson {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const chunkLength = view.getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(glb.slice(20, 20 + chunkLength))) as GlbJson
}

function triangleCount(geometry: ReturnType<typeof createProceduralGeometryObject>): number {
  return (geometry.index?.count ?? geometry.attributes.position.count) / 3
}

function addFastener(scene: Scene, geometry: ProceduralGeometry): Scene {
  return {
    ...scene,
    nodes: [
      ...scene.nodes,
      {
        id: 'n_b2bolt00001',
        type: 'mesh',
        name: 'M8×30 六角螺栓',
        parentId: null,
        transform: { position: [0, 0.02, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        geometry,
        materialId: Object.keys(scene.materials)[0] ?? null,
        visible: true,
        locked: false,
        castShadow: true,
        receiveShadow: true,
      },
    ],
  }
}

describe('B2 紧固件几何与导出', () => {
  it('M8×30 六角螺栓：网格包围盒、面数与 glTF 导出尺寸一致', async () => {
    const geometry = createProceduralGeometryObject(M8_BOLT)
    geometry.computeBoundingBox()
    const bounds = geometry.boundingBox!
    const size = bounds.getSize(new THREE.Vector3())
    const triangles = triangleCount(geometry)

    expect(triangles).toBe(1230)
    expect(triangles).toBeLessThanOrEqual(4000)
    // C2.6 gate：10 套 M8 螺栓 + 螺母 + 垫圈（1230 + 96 + 192）× 10。
    expect((triangles + 96 + 192) * 10).toBeLessThan(50_000)
    expect(size.y).toBeCloseTo(0.0353, 5)
    expect(size.x).toBeCloseTo(0.01501, 4)
    // 六角从 +X 方向的顶点起画：X 向为外接圆直径，Z 向为对边宽。
    expect(size.z).toBeCloseTo(0.013, 4)
    geometry.dispose()

    const scene = addFastener(createDefaultScene({ projectType: 'generic' }), M8_BOLT)
    const glb = await exportSceneToGlb(scene)
    expect(new TextDecoder().decode(glb.slice(0, 4))).toBe('glTF')

    const positions = (readGlbJson(glb).accessors ?? []).filter(
      (accessor) => accessor.type === 'VEC3' && accessor.min && accessor.max,
    )
    // 位置与法线都是 VEC3；法线范围只有 -1..1，用高度筛出 POSITION accessor。
    const position = positions.find((accessor) => accessor.max![1]! - accessor.min![1]! > 0.02)
    expect(position).toBeDefined()
    const min = position!.min!
    const max = position!.max!
    expect(max[1]! - min[1]!).toBeCloseTo(0.0353, 4)
    expect(max[0]! - min[0]!).toBeCloseTo(0.01501, 4)

    const report = await validateBytes(glb, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors).toBe(0)
  })

  it('M8×12 紧定螺钉：无头全长螺纹，包围盒与 GLB 一致', async () => {
    const geometry = createProceduralGeometryObject(M8_SET_SCREW)
    geometry.computeBoundingBox()
    const size = geometry.boundingBox!.getSize(new THREE.Vector3())
    // 无头零件的高度就是名义杆长 0.012 m；包围盒 X/Z 由牙顶外径决定。
    expect(size.y).toBeCloseTo(0.012, 5)
    expect(triangleCount(geometry)).toBeGreaterThan(0)
    expect(triangleCount(geometry)).toBeLessThanOrEqual(4000)
    geometry.dispose()

    const scene = addFastener(createDefaultScene({ projectType: 'generic' }), M8_SET_SCREW)
    const glb = await exportSceneToGlb(scene)
    const positions = (readGlbJson(glb).accessors ?? []).filter(
      (accessor) => accessor.type === 'VEC3' && accessor.min && accessor.max,
    )
    const position = positions.find((accessor) => accessor.max![1]! - accessor.min![1]! > 0.008)
    expect(position).toBeDefined()
    expect(position!.max![1]! - position!.min![1]!).toBeCloseTo(0.012, 4)

    const report = await validateBytes(glb, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors).toBe(0)
  })

  it('锚点 head/tip/axis 与 bbox 中心口径一致', () => {
    const metrics = computeAssetMetrics(M8_BOLT, null)
    expect(metrics.bbox.size[1]).toBeCloseTo(0.0353, 5)
    expect(metrics.anchors.head).toEqual([0, 0.015, 0])
    expect(metrics.anchors.tip).toEqual([0, -0.01765, 0])
    expect(metrics.anchors.axis).toEqual([0, 1, 0])
    expect(metrics.metrics.triangles).toBe(1230)
  })
})

describe('B2 工业模板', () => {
  const variants: IndustrialTemplateVariant[] = ['inspection', 'gearbox', 'profile']

  it.each(variants)('%s 模板可 compose v3 且节点 ≤60', (variant) => {
    const scene = createIndustrialTemplateScene(variant, { now: new Date(1_700_000_000_000) })
    expect(scene.nodes.length).toBeLessThanOrEqual(60)

    const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION)
    expect(composed.success).toBe(true)
    if (!composed.success) return
    expect(composed.data.schemaVersion).toBe(3)
    expect(composed.data.nodes.length).toBe(scene.nodes.length)
  })

  it.each(variants)('%s 模板导出 GLB 通过 Khronos 校验', async (variant) => {
    const scene = createIndustrialTemplateScene(variant)
    const glb = await exportSceneToGlb(scene, { includeLights: false })
    expect(new TextDecoder().decode(glb.slice(0, 4))).toBe('glTF')
    const report = await validateBytes(glb, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors).toBe(0)
  })

  it('齿轮箱/型材框架用占位节点标记，单件台放 M8×30', () => {
    const inspection = createIndustrialTemplateScene('inspection')
    const bolt = inspection.nodes.find(
      (node): node is Extract<SceneNode, { type: 'mesh' }> => node.id === 'n_inspectbolt001',
    )
    expect(bolt?.geometry).toMatchObject({
      shape: 'threadedFastener',
      partType: 'bolt',
      headType: 'hex',
      params: { diameter: 0.008, pitch: 0.00125, length: 0.03 },
    })

    for (const variant of ['gearbox', 'profile'] as const) {
      const scene = createIndustrialTemplateScene(variant)
      expect(scene.nodes.some((node) => node.name.includes('占位'))).toBe(true)
    }
  })
})
