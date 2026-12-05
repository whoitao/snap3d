import { describe, expect, it } from 'vitest'

import {
  MODEL_MAX_TRIANGLES,
  ModelValidationError,
  detectModelFormat,
  inspectModelBytes,
} from './model'

function expectCode(fn: () => unknown, code: string) {
  try {
    fn()
  } catch (error) {
    expect(error).toBeInstanceOf(ModelValidationError)
    expect((error as ModelValidationError).code).toBe(code)
    return
  }
  throw new Error(`expected ModelValidationError(${code})`)
}

function glb(document: unknown): Uint8Array {
  const json = new TextEncoder().encode(JSON.stringify(document))
  const jsonPadding = (4 - (json.byteLength % 4)) % 4
  const chunkLength = json.byteLength + jsonPadding
  const total = 12 + 8 + chunkLength
  const bytes = new Uint8Array(total)
  const view = new DataView(bytes.buffer)
  view.setUint32(0, 0x46546c67, true)
  view.setUint32(4, 2, true)
  view.setUint32(8, total, true)
  view.setUint32(12, chunkLength, true)
  view.setUint32(16, 0x4e4f534a, true)
  bytes.set(json, 20)
  bytes.fill(0x20, 20 + json.byteLength)
  return bytes
}

function gltf(document: unknown): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(document))
}

function baseDocument(overrides: Record<string, unknown> = {}) {
  return {
    asset: { version: '2.0' },
    ...overrides,
  }
}

describe('D12 模型格式与轻量校验', () => {
  it('扩展名优先，MIME 兜底', () => {
    expect(detectModelFormat('chair.GLB', 'application/octet-stream')).toBe('glb')
    expect(detectModelFormat('scene.gltf')).toBe('gltf')
    expect(detectModelFormat('part.obj')).toBe('obj')
    expect(detectModelFormat('part.stl')).toBe('stl')
    expect(detectModelFormat('', 'model/gltf-binary')).toBe('glb')
    expect(detectModelFormat('', 'model/stl')).toBe('stl')
    expect(detectModelFormat('notes.txt')).toBeNull()
    expect(detectModelFormat('')).toBeNull()
  })

  it('统计 OBJ 三角面、顶点与对象数', () => {
    const obj = [
      'o Chair',
      'v 0 0 0',
      'v 1 0 0',
      'v 0 1 0',
      'v 1 1 0',
      'f 1 2 3',
      'f 2 4 3',
      'g Legs',
    ].join('\n')

    expect(inspectModelBytes(new TextEncoder().encode(obj), 'obj')).toEqual({
      triangleCount: 2,
      vertexCount: 4,
      meshCount: 2,
    })
  })

  it('统计二进制 STL 三角面', () => {
    const count = 3
    const bytes = new Uint8Array(84 + count * 50)
    new DataView(bytes.buffer).setUint32(80, count, true)

    expect(inspectModelBytes(bytes, 'stl')).toEqual({
      triangleCount: count,
      vertexCount: count * 3,
      meshCount: 1,
    })
  })

  it('统计 ASCII STL 三角面', () => {
    const stl = [
      'solid part',
      'facet normal 0 0 1',
      'outer loop',
      'vertex 0 0 0',
      'vertex 1 0 0',
      'vertex 0 1 0',
      'endloop',
      'endfacet',
      'facet normal 0 0 1',
      'outer loop',
      'vertex 1 0 0',
      'vertex 1 1 0',
      'vertex 0 1 0',
      'endloop',
      'endfacet',
      'endsolid part',
    ].join('\n')

    expect(inspectModelBytes(new TextEncoder().encode(stl), 'stl').triangleCount).toBe(2)
  })

  it('GLB 统计索引三角面与顶点', () => {
    const bytes = glb(
      baseDocument({
        accessors: [
          { count: 12, type: 'SCALAR' },
          { count: 8, type: 'VEC3' },
        ],
        meshes: [
          {
            primitives: [
              { indices: 0, attributes: { POSITION: 1 } },
              { mode: 0, attributes: { POSITION: 1 } },
            ],
          },
        ],
      }),
    )

    expect(inspectModelBytes(bytes, 'glb')).toEqual({
      triangleCount: 4,
      vertexCount: 8,
      meshCount: 1,
    })
  })

  it('拒绝损坏的 GLB', () => {
    expectCode(() => inspectModelBytes(new Uint8Array(), 'glb'), 'damaged')
    expectCode(() => inspectModelBytes(new TextEncoder().encode('not-a-glb'), 'glb'), 'damaged')
    const brokenMagic = glb(baseDocument())
    brokenMagic[0] = 0
    expectCode(() => inspectModelBytes(brokenMagic, 'glb'), 'damaged')
  })

  it('拒绝 Draco、Meshopt 与 KTX2 压缩', () => {
    expectCode(
      () =>
        inspectModelBytes(
          gltf(baseDocument({ extensionsRequired: ['KHR_draco_mesh_compression'] })),
          'gltf',
        ),
      'draco',
    )
    expectCode(
      () =>
        inspectModelBytes(
          gltf(baseDocument({ extensionsRequired: ['EXT_meshopt_compression'] })),
          'gltf',
        ),
      'meshopt',
    )
    expectCode(
      () =>
        inspectModelBytes(
          gltf(baseDocument({ extensionsRequired: ['KHR_texture_basisu'] })),
          'gltf',
        ),
      'ktx2',
    )
  })

  it('拒绝外部 .bin 与外部贴图', () => {
    expectCode(
      () =>
        inspectModelBytes(
          gltf(
            baseDocument({
              buffers: [{ uri: 'model.bin', byteLength: 12 }],
            }),
          ),
          'gltf',
        ),
      'external_resource',
    )
    expectCode(
      () =>
        inspectModelBytes(
          gltf(
            baseDocument({
              images: [{ uri: 'textures/color.png' }],
            }),
          ),
          'gltf',
        ),
      'external_resource',
    )
  })

  it('内嵌 data URI 资源可以导入', () => {
    const info = inspectModelBytes(
      gltf(
        baseDocument({
          buffers: [{ uri: 'data:application/octet-stream;base64,AAAA', byteLength: 3 }],
          images: [{ uri: 'data:image/png;base64,AAAA' }],
        }),
      ),
      'gltf',
    )
    expect(info).toEqual({ triangleCount: 0, vertexCount: 0, meshCount: 0 })
  })

  it('拒绝动画与骨骼', () => {
    expectCode(
      () => inspectModelBytes(gltf(baseDocument({ animations: [{}] })), 'gltf'),
      'animations',
    )
    expectCode(() => inspectModelBytes(gltf(baseDocument({ skins: [{}] })), 'gltf'), 'skinning')
  })

  it('三角面超过 15 万时拒绝', () => {
    const count = MODEL_MAX_TRIANGLES + 1
    const bytes = glb(
      baseDocument({
        accessors: [{ count: count * 3, type: 'SCALAR' }],
        meshes: [{ primitives: [{ indices: 0 }] }],
      }),
    )
    expectCode(() => inspectModelBytes(bytes, 'glb'), 'triangles')
  })
})
