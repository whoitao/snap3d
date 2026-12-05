import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import { createDefaultScene, createSceneId, type Scene } from './index'
import { exportSceneFile } from './three'
import { parseModelFile } from './importers'

// GLTFLoader 的 data URI 分支会派发 ProgressEvent；Node 测试环境没有该全局。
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

function readGlbJson(glb: Uint8Array): {
  nodes?: Array<{ name?: string; mesh?: number }>
  meshes?: unknown[]
} {
  const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const chunkLength = view.getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + chunkLength))) as {
    nodes?: Array<{ name?: string; mesh?: number }>
    meshes?: unknown[]
  }
}

function addBox(scene: Scene, position: [number, number, number], name = '箱体'): Scene {
  const materialId = Object.keys(scene.materials)[0]!
  return {
    ...scene,
    nodes: [
      ...scene.nodes,
      {
        id: createSceneId('n'),
        type: 'mesh',
        name,
        parentId: null,
        transform: {
          position,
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

function boxScene(): Scene {
  return addBox(createDefaultScene({ projectType: 'generic' }), [0, 0.5, 0])
}

describe('D12.7–D12.9 多格式导出与回读', () => {
  it('GLB 导出可被导入器重新解析，网格与三角面一致', async () => {
    const scene = boxScene()
    const result = await exportSceneFile(scene, {
      format: 'glb',
      includeLights: false,
      includeCameras: false,
    })

    expect(result.mimeType).toBe('model/gltf-binary')
    expect(result.extension).toBe('glb')
    const template = await parseModelFile(result.data, 'glb')
    expect(template.meshes).toHaveLength(1)
    expect(template.triangleCount).toBe(12)
    expect(template.vertexCount).toBeGreaterThan(0)
  })

  it('glTF 导出为内嵌资源 JSON 并能回读', async () => {
    const result = await exportSceneFile(boxScene(), {
      format: 'gltf',
      includeLights: false,
      includeCameras: false,
    })
    const json = JSON.parse(new TextDecoder().decode(result.data)) as {
      asset?: { version?: string }
      buffers?: Array<{ uri?: string }>
    }

    expect(result.mimeType).toBe('model/gltf+json')
    expect(json.asset?.version).toBe('2.0')
    expect(json.buffers?.every((buffer) => buffer.uri?.startsWith('data:'))).toBe(true)

    const template = await parseModelFile(result.data, 'gltf')
    expect(template.meshes).toHaveLength(1)
  })

  it('OBJ 导出为 ZIP，包含 MTL、贴图清单与降级提示', async () => {
    const result = await exportSceneFile(boxScene(), {
      format: 'obj',
      includeLights: false,
      includeCameras: false,
    })
    const entries = unzipSync(result.data)
    const obj = new TextDecoder().decode(entries['model.obj'])
    const mtl = new TextDecoder().decode(entries['model.mtl'])

    expect(result.mimeType).toBe('application/zip')
    expect(result.extension).toBe('obj')
    expect(obj).toContain('mtllib model.mtl')
    expect(obj).toContain('usemtl')
    expect(mtl).toContain('newmtl')
    expect(mtl).toContain('Kd ')
    expect(result.warnings).toContain('obj_pbr_approximated')

    const template = await parseModelFile(entries['model.obj']!, 'obj')
    expect(template.meshes).toHaveLength(1)
    expect(template.triangleCount).toBe(12)
  })

  it('STL 二进制与 ASCII 均保留三角面', async () => {
    const binary = await exportSceneFile(boxScene(), {
      format: 'stl',
      includeLights: false,
      includeCameras: false,
      stlBinary: true,
    })
    expect(binary.warnings).toContain('stl_no_materials')
    const count = new DataView(
      binary.data.buffer,
      binary.data.byteOffset,
      binary.data.byteLength,
    ).getUint32(80, true)
    expect(count).toBe(12)
    expect((await parseModelFile(binary.data, 'stl')).triangleCount).toBe(12)

    const ascii = await exportSceneFile(boxScene(), {
      format: 'stl',
      includeLights: false,
      includeCameras: false,
      stlBinary: false,
    })
    const text = new TextDecoder().decode(ascii.data)
    expect(text.startsWith('solid')).toBe(true)
    expect((await parseModelFile(ascii.data, 'stl')).triangleCount).toBe(12)
  })

  it('单位缩放 0.01 写入导出根变换', async () => {
    const result = await exportSceneFile(boxScene(), {
      format: 'glb',
      includeLights: false,
      includeCameras: false,
      unitScale: 0.01,
    })
    const template = await parseModelFile(result.data, 'glb')

    expect(template.meshes[0]!.scale[0]).toBeCloseTo(0.01, 5)
    expect(template.meshes[0]!.scale[1]).toBeCloseTo(0.01, 5)
    expect(template.meshes[0]!.scale[2]).toBeCloseTo(0.01, 5)
  })

  it('仅导出选中节点时只保留选中子树', async () => {
    const scene = addBox(boxScene(), [2, 0.5, 0], '第二个箱体')
    const selected = scene.nodes.find((node) => node.type === 'mesh')!
    const result = await exportSceneFile(scene, {
      format: 'glb',
      includeLights: false,
      includeCameras: false,
      selectedIds: [selected.id],
    })
    const template = await parseModelFile(result.data, 'glb')

    expect(template.meshes).toHaveLength(1)
    expect(template.meshes[0]!.name).toContain('箱体')
  })

  it('选中组时导出整棵子树，未选中的兄弟节点被排除', async () => {
    const base = addBox(boxScene(), [2, 0.5, 0], '组外箱体')
    const groupId = createSceneId('n')
    const grouped: Scene = {
      ...base,
      nodes: [
        {
          id: groupId,
          type: 'group',
          name: '导入组',
          parentId: null,
          transform: {
            position: [2, 3, 4],
            rotation: [0, 0, 0, 1],
            scale: [1, 1, 1],
          },
          visible: true,
          locked: false,
        },
        ...base.nodes.map((node) =>
          node.type === 'mesh' && node.name === '箱体'
            ? {
                ...node,
                parentId: groupId,
                transform: { ...node.transform, position: [1, 0, 0] as [number, number, number] },
              }
            : node,
        ),
      ],
    }

    const result = await exportSceneFile(grouped, {
      format: 'glb',
      includeLights: false,
      includeCameras: false,
      selectedIds: [groupId],
    })
    const template = await parseModelFile(result.data, 'glb')

    expect(template.meshes).toHaveLength(1)
    expect(template.meshes[0]!.name).toBe('箱体')
    expect(template.meshes[0]!.position).toEqual([3, 3, 4])
  })

  it('模型节点走 resolveModel；缺失时保留节点但不中断导出', async () => {
    const base = createDefaultScene({ projectType: 'generic' })
    const materialId = Object.keys(base.materials)[0]!
    const scene: Scene = {
      ...base,
      nodes: [
        ...base.nodes,
        {
          id: createSceneId('n'),
          type: 'mesh',
          name: '导入模型',
          parentId: null,
          transform: {
            position: [0, 0, 0],
            rotation: [0, 0, 0, 1],
            scale: [1, 1, 1],
          },
          geometry: {
            kind: 'model',
            modelId: '00000000-0000-4000-8000-000000000001',
            meshKey: 'Part',
          },
          materialId,
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        },
      ],
    }

    const resolved = await exportSceneFile(scene, {
      format: 'glb',
      includeLights: false,
      includeCameras: false,
      resolveModel: async () => new THREE.BoxGeometry(1, 1, 1),
    })
    expect((await parseModelFile(resolved.data, 'glb')).meshes).toHaveLength(1)

    const missing = await exportSceneFile(scene, {
      format: 'glb',
      includeLights: false,
      includeCameras: false,
      resolveModel: async () => null,
    })
    const json = readGlbJson(missing.data)
    expect(missing.data.byteLength).toBeGreaterThan(20)
    expect(json.meshes ?? []).toHaveLength(0)
    expect(json.nodes?.some((node) => node.name === '导入模型')).toBe(true)
  })
})
