import { validateBytes } from 'gltf-validator'
import { describe, expect, it } from 'vitest'

import {
  createDefaultScene,
  createSceneId,
  exportSceneToGlb,
  mapRenderProfileToGltf,
  resolveRenderProfile,
  type ProceduralGeometry,
  type Scene,
} from './index'

interface GlbJson {
  extensions?: {
    KHR_lights_punctual?: { lights?: Array<{ name?: string }> }
  }
  nodes?: Array<{ name?: string; camera?: number; extensions?: Record<string, unknown> }>
  cameras?: Array<{ type?: string }>
}

/** 读取 GLB 的 JSON chunk（12 字节头 + 8 字节 chunk 头），用于断言导出内容。 */
function readGlbJson(glb: Uint8Array): GlbJson {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const chunkLength = view.getUint32(12, true)
  const chunk = glb.slice(20, 20 + chunkLength)
  return JSON.parse(new TextDecoder().decode(chunk)) as GlbJson
}

function addBox(scene: Scene, index: number): Scene {
  const materialId = Object.keys(scene.materials)[0]!

  return {
    ...scene,
    nodes: [
      ...scene.nodes,
      {
        id: createSceneId('n'),
        type: 'mesh',
        name: `箱体 ${index}`,
        parentId: null,
        transform: {
          position: [index * 1.2, 0.5, 0],
          rotation: [0, 0, 0, 1],
          scale: [1, 1, 1],
        },
        geometry: {
          kind: 'primitive',
          shape: 'box',
          params: { width: 1, height: 1, depth: 1 },
        },
        materialId,
        visible: true,
        locked: false,
        castShadow: true,
        receiveShadow: true,
      },
    ],
  }
}

function addProcedural(scene: Scene, geometry: ProceduralGeometry, index: number): Scene {
  const materialId = Object.keys(scene.materials)[0]!
  return {
    ...scene,
    nodes: [
      ...scene.nodes,
      {
        id: createSceneId('n'),
        type: 'mesh',
        name: `曲面 ${index}`,
        parentId: null,
        transform: {
          position: [index * 1.5, 0.5, 0],
          rotation: [0, 0, 0, 1],
          scale: [1, 1, 1],
        },
        geometry,
        materialId,
        visible: true,
        locked: false,
        castShadow: true,
        receiveShadow: true,
      },
    ],
  }
}

describe('GLB 导出', () => {
  it('5 个对象导出的 GLB 通过 Khronos glTF Validator', async () => {
    let scene = createDefaultScene({ projectType: 'generic' })
    for (let index = 0; index < 5; index += 1) scene = addBox(scene, index)

    const glb = await exportSceneToGlb(scene)
    const magic = new TextDecoder().decode(glb.slice(0, 4))

    expect(magic).toBe('glTF')
    expect(glb.byteLength).toBeGreaterThan(100)

    const report = await validateBytes(glb, { maxIssues: 100, ignoredIssues: [] })
    const errors = report.issues.messages.filter((message) => message.severity === 0)

    expect(errors).toEqual([])
    expect(report.issues.numErrors).toBe(0)
  })

  it('五种程序化曲面导出的 GLB 通过 Khronos glTF Validator', async () => {
    let scene = createDefaultScene({ projectType: 'generic' })
    const shapes: ProceduralGeometry[] = [
      {
        kind: 'procedural',
        shape: 'hyperbolicParaboloid',
        params: { width: 1, depth: 1, height: 0.5, uSegments: 8, vSegments: 8 },
      },
      {
        kind: 'procedural',
        shape: 'hyperboloidOneSheet',
        params: { radius: 0.5, height: 1, radialSegments: 12, heightSegments: 6 },
      },
      {
        kind: 'procedural',
        shape: 'hyperboloidTwoSheet',
        params: { radius: 0.35, height: 1.2, radialSegments: 12, heightSegments: 6 },
      },
      {
        kind: 'procedural',
        shape: 'helicoid',
        params: { radius: 0.6, height: 1, turns: 1.5, radialSegments: 12, heightSegments: 8 },
      },
      {
        kind: 'procedural',
        shape: 'surfaceOfRevolution',
        profile: 'bowl',
        params: { radius: 0.5, height: 1, radialSegments: 12, heightSegments: 6 },
      },
    ]
    shapes.forEach((geometry, index) => {
      scene = addProcedural(scene, geometry, index)
    })

    const glb = await exportSceneToGlb(scene)
    expect(new TextDecoder().decode(glb.slice(0, 4))).toBe('glTF')

    const report = await validateBytes(glb, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors).toBe(0)
    expect(report.issues.messages.filter((message) => message.severity === 0)).toEqual([])
  })

  it('profile 作为唯一灯光来源：预设灯与场景灯合并后不重复导出', async () => {
    const base = createDefaultScene({ projectType: 'generic' })
    const sceneLightId = createSceneId('n')
    const scene: Scene = {
      ...base,
      nodes: [
        ...base.nodes,
        {
          id: sceneLightId,
          type: 'light',
          name: '场景方向光',
          parentId: null,
          transform: {
            position: [1, 2, 3],
            rotation: [0, 0, 0, 1],
            scale: [1, 1, 1],
          },
          light: {
            kind: 'directional',
            color: '#ffffff',
            intensity: 1.2,
            target: [0, 0, 0],
            castShadow: true,
          },
          visible: true,
          locked: false,
        },
      ],
    }

    const profile = resolveRenderProfile(scene)
    const mapping = mapRenderProfileToGltf(profile)
    const expected = mapping.lights.reduce((total, group) => total + group.lights.length, 0)

    // 默认预设（半球光 1 + 方向光 1）+ 场景方向光 1；半球光拆成 2 盏方向光 → 4 盏。
    expect(expected).toBe(4)

    const glb = await exportSceneToGlb(scene, {
      profile,
      includeLights: true,
      includeCameras: false,
    })
    const json = readGlbJson(glb)
    const lights = json.extensions?.KHR_lights_punctual?.lights ?? []

    expect(lights).toHaveLength(expected)
    // buildSceneGroup 的 includeLights 被关闭，场景灯节点只经 profile 导出一份。
    expect(lights.filter((light) => light.name?.startsWith(`${sceneLightId}:`))).toHaveLength(1)
    expect(lights.some((light) => light.name === 'env:0:directional:0')).toBe(true)

    const report = await validateBytes(glb, { maxIssues: 100, ignoredIssues: [] })
    expect(report.issues.numErrors).toBe(0)
  })

  it('includeLights=false 时不导出任何灯光（即使传入 profile）', async () => {
    const scene = createDefaultScene({ projectType: 'generic' })
    const profile = resolveRenderProfile(scene)
    const glb = await exportSceneToGlb(scene, { profile, includeLights: false })
    const json = readGlbJson(glb)

    expect(json.extensions?.KHR_lights_punctual?.lights ?? []).toHaveLength(0)
  })

  it('默认包含场景相机，includeCameras=false 时移除（D9.8 查看器切换口径）', async () => {
    const scene = createDefaultScene({ projectType: 'generic' })

    const withCameras = readGlbJson(await exportSceneToGlb(scene))
    expect(withCameras.cameras?.length ?? 0).toBeGreaterThan(0)
    expect(withCameras.nodes?.some((node) => node.camera !== undefined)).toBe(true)

    const withoutCameras = readGlbJson(await exportSceneToGlb(scene, { includeCameras: false }))
    expect(withoutCameras.cameras ?? []).toHaveLength(0)
    expect(withoutCameras.nodes?.some((node) => node.camera !== undefined)).toBe(false)
  })
})
