import {
  DEFAULT_PROCEDURAL_PARAMS,
  PROCEDURAL_SHAPES,
  estimateTriangles,
  previewGeometryParams,
  type ProceduralGeometry,
  type ProceduralShape,
  type RevolutionProfile,
} from '@snap3d/shared'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import { createGeometryObject } from './geometry'
import { createDefaultScene } from './defaults'
import { createProceduralGeometryObject } from './procedural'
import {
  composeSceneV3,
  DEFAULT_SCENE_V3_PRESENTATION,
  normalizeSceneForRuntime,
} from './v3-presentation'

type ParamCase = { label: string; params: Readonly<Record<string, number>> }
type SurfaceShape = Exclude<
  ProceduralShape,
  | 'threadedFastener'
  | 'involuteGear'
  | 'rack'
  | 'sprocket'
  | 'shaft'
  | 'extrusionProfile'
  | 'bearing'
  | 'wall'
>

/** 本文件只覆盖网格化曲面；机械零件与墙体走独立测试（三角面/包围盒口径不同）。 */
const NON_SURFACE_SHAPES = [
  'threadedFastener',
  'involuteGear',
  'rack',
  'sprocket',
  'shaft',
  'extrusionProfile',
  'bearing',
  'wall',
] as const

const SURFACE_SHAPES = PROCEDURAL_SHAPES.filter(
  (shape): shape is SurfaceShape => !NON_SURFACE_SHAPES.includes(shape as never),
)

function asProcedural(
  shape: ProceduralShape,
  params: Readonly<Record<string, number>>,
  profile: RevolutionProfile = 'vase',
): ProceduralGeometry {
  return {
    kind: 'procedural',
    shape,
    ...(shape === 'surfaceOfRevolution' ? { profile } : {}),
    params,
  } as unknown as ProceduralGeometry
}

function triangleCount(geometry: THREE.BufferGeometry): number {
  return (geometry.index?.count ?? geometry.attributes.position.count) / 3
}

function segmentKeys(shape: SurfaceShape): [string, string] {
  return shape === 'hyperbolicParaboloid'
    ? ['uSegments', 'vSegments']
    : ['radialSegments', 'heightSegments']
}

function sheetsOf(shape: SurfaceShape): number {
  return shape === 'hyperboloidTwoSheet' ? 2 : 1
}

const CASES: Record<SurfaceShape, ParamCase[]> = {
  hyperbolicParaboloid: [
    { label: 'default', params: DEFAULT_PROCEDURAL_PARAMS.hyperbolicParaboloid },
    {
      label: 'min',
      params: { width: 0.01, depth: 0.01, height: 0.01, uSegments: 4, vSegments: 2 },
    },
    {
      label: 'max',
      params: { width: 10, depth: 10, height: 5, uSegments: 128, vSegments: 128 },
    },
  ],
  hyperboloidOneSheet: [
    { label: 'default', params: DEFAULT_PROCEDURAL_PARAMS.hyperboloidOneSheet },
    { label: 'min', params: { radius: 0.01, height: 0.01, radialSegments: 3, heightSegments: 2 } },
    {
      label: 'max',
      params: { radius: 5, height: 10, radialSegments: 128, heightSegments: 128 },
    },
  ],
  hyperboloidTwoSheet: [
    { label: 'default', params: DEFAULT_PROCEDURAL_PARAMS.hyperboloidTwoSheet },
    { label: 'min', params: { radius: 0.01, height: 0.01, radialSegments: 3, heightSegments: 2 } },
    {
      label: 'max',
      params: { radius: 5, height: 10, radialSegments: 128, heightSegments: 128 },
    },
  ],
  helicoid: [
    { label: 'default', params: DEFAULT_PROCEDURAL_PARAMS.helicoid },
    {
      label: 'min',
      params: { radius: 0.01, height: 0.01, turns: 0.25, radialSegments: 3, heightSegments: 2 },
    },
    {
      label: 'max',
      params: { radius: 5, height: 10, turns: 8, radialSegments: 128, heightSegments: 128 },
    },
  ],
  surfaceOfRevolution: [
    { label: 'default', params: DEFAULT_PROCEDURAL_PARAMS.surfaceOfRevolution },
    { label: 'min', params: { radius: 0.01, height: 0.01, radialSegments: 3, heightSegments: 2 } },
    {
      label: 'max',
      params: { radius: 5, height: 10, radialSegments: 128, heightSegments: 128 },
    },
  ],
}

function expectFiniteAttributes(geometry: THREE.BufferGeometry): void {
  for (const name of ['position', 'normal', 'uv']) {
    const attribute = geometry.getAttribute(name)
    expect(attribute, name).toBeDefined()
    expect(attribute.itemSize, name).toBeGreaterThan(0)
    for (let index = 0; index < attribute.array.length; index += 1) {
      if (!Number.isFinite(attribute.array[index])) {
        throw new Error(`${name}[${index}] 非有限数值`)
      }
    }
  }
  expect(geometry.boundingBox).not.toBeNull()
  expect(geometry.boundingSphere).not.toBeNull()
  const box = geometry.boundingBox!
  for (const value of [...box.min.toArray(), ...box.max.toArray()]) {
    expect(Number.isFinite(value)).toBe(true)
  }
  expect(Number.isFinite(geometry.boundingSphere!.radius)).toBe(true)
}

describe('V2.1.2 · 程序化曲面几何', () => {
  it('五种曲面均生成索引几何，顶点/索引数量与注册表公式严格一致', () => {
    for (const shape of SURFACE_SHAPES) {
      for (const { label, params } of CASES[shape]) {
        const geometry = createProceduralGeometryObject(asProcedural(shape, params))
        const [uKey, vKey] = segmentKeys(shape)
        const u = params[uKey]
        const v = params[vKey]
        const sheets = sheetsOf(shape)

        expect(geometry.index, `${shape}/${label}`).not.toBeNull()
        expect(geometry.attributes.position.count, `${shape}/${label}`).toBe(
          (u + 1) * (v + 1) * sheets,
        )
        expect(geometry.index!.count, `${shape}/${label}`).toBe(u * v * 6 * sheets)
        expect(triangleCount(geometry), `${shape}/${label}`).toBe(u * v * 2 * sheets)
        expect(
          estimateTriangles(shape, params).triangles,
          `${shape}/${label} 与注册表估值一致`,
        ).toBe(u * v * 2 * sheets)

        expectFiniteAttributes(geometry)
        geometry.dispose()
      }
    }
  })

  it('预览按一半分段并 clamp 到 8–64，入库参数不受影响', () => {
    for (const shape of SURFACE_SHAPES) {
      const params: Record<string, number> = { ...DEFAULT_PROCEDURAL_PARAMS[shape] }
      const [uKey, vKey] = segmentKeys(shape)
      const preview = previewGeometryParams(params)
      const geometry = createProceduralGeometryObject(asProcedural(shape, params), {
        preview: true,
      })

      expect(preview[uKey], `${shape} ${uKey}`).toBe(Math.min(64, Math.max(8, params[uKey] / 2)))
      expect(preview[vKey], `${shape} ${vKey}`).toBe(Math.min(64, Math.max(8, params[vKey] / 2)))
      expect(params[uKey], `${shape} 不写回预览值`).toBe(
        (DEFAULT_PROCEDURAL_PARAMS[shape] as Record<string, number>)[uKey],
      )
      expect(triangleCount(geometry), shape).toBe(
        preview[uKey] * preview[vKey] * 2 * sheetsOf(shape),
      )
      expectFiniteAttributes(geometry)
      geometry.dispose()
    }

    // 最小分段反而被抬到 8，保证预览仍能看出曲面。
    const tiny = asProcedural('hyperboloidOneSheet', {
      radius: 0.5,
      height: 1,
      radialSegments: 3,
      heightSegments: 2,
    })
    const tinyPreview = previewGeometryParams(tiny.params)
    expect(tinyPreview.radialSegments).toBe(8)
    expect(tinyPreview.heightSegments).toBe(8)
  })

  it('螺旋面的 turns 属于形状参数，预览不缩放', () => {
    const helicoid = asProcedural('helicoid', {
      radius: 0.6,
      height: 1,
      turns: 3,
      radialSegments: 32,
      heightSegments: 24,
    })
    expect(previewGeometryParams(helicoid.params).turns).toBe(3)
  })

  it('旋转体三种母线都能生成有限几何，且轮廓不同', () => {
    const profiles: RevolutionProfile[] = ['vase', 'lampshade', 'bowl']
    const midRadii = new Map<RevolutionProfile, number>()

    for (const profile of profiles) {
      const params = DEFAULT_PROCEDURAL_PARAMS.surfaceOfRevolution
      const geometry = createProceduralGeometryObject(
        asProcedural('surfaceOfRevolution', params, profile),
      )
      expectFiniteAttributes(geometry)
      const columns = params.radialSegments + 1
      const midRow = Math.floor(params.heightSegments / 2)
      // u=0 时顶点位于 +X 轴方向，x 即该高度的母线半径。
      midRadii.set(profile, Number(geometry.attributes.position.getX(midRow * columns).toFixed(4)))
      geometry.dispose()
    }

    expect(midRadii.get('vase')).toBeGreaterThan(midRadii.get('bowl')!)
    expect(new Set(midRadii.values()).size).toBe(3)
  })

  it('createGeometryObject 统一分发 primitive / procedural', () => {
    const primitive = createGeometryObject({
      kind: 'primitive',
      shape: 'box',
      params: { width: 1, height: 1, depth: 1 },
    })
    expect(primitive.index!.count).toBe(36)
    primitive.dispose()

    const procedural = createGeometryObject(
      asProcedural('helicoid', DEFAULT_PROCEDURAL_PARAMS.helicoid),
    )
    expect(procedural.index!.count).toBeGreaterThan(0)
    procedural.dispose()
  })

  it('未知曲面抛错，不静默降级', () => {
    const unknown = {
      kind: 'procedural',
      shape: 'torusKnot',
      params: {},
    } as unknown as ProceduralGeometry
    expect(() => createProceduralGeometryObject(unknown)).toThrow(/未注册的程序化曲面/)
  })

  it('v2 编辑底稿（本地草稿）恢复时保留程序化曲面节点', () => {
    const base = createDefaultScene({ projectType: 'generic' })
    const geometry = asProcedural(
      'surfaceOfRevolution',
      {
        ...DEFAULT_PROCEDURAL_PARAMS.surfaceOfRevolution,
      },
      'bowl',
    )
    const scene = {
      ...base,
      nodes: [
        ...base.nodes,
        {
          id: 'n_draft_proc01',
          type: 'mesh' as const,
          name: '碗',
          parentId: null,
          transform: {
            position: [0, 0.5, 0] as [number, number, number],
            rotation: [0, 0, 0, 1] as [number, number, number, number],
            scale: [1, 1, 1] as [number, number, number],
          },
          geometry,
          materialId: null,
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        },
      ],
    }

    // 编辑器草稿恢复会先经 composeSceneV3 升级，再由 v3 运行时转回 v2 底稿。
    const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION)
    expect(composed.success).toBe(true)
    if (!composed.success) return
    const runtime = normalizeSceneForRuntime(composed.data)
    const restored = runtime.scene.nodes.find((node) => node.id === 'n_draft_proc01')
    expect(restored?.type).toBe('mesh')
    if (!restored || restored.type !== 'mesh') return
    expect(restored.geometry).toEqual(geometry)
  })
})
