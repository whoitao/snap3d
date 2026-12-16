import { BoxGeometry, BufferGeometry, Float32BufferAttribute } from 'three'
import { describe, expect, it } from 'vitest'

import {
  EDITABLE_MESH_MAX_TRIANGLES,
  EditableMeshLimitError,
  assertEditableMeshLimit,
  bufferGeometryFromEditableMesh,
  editableMeshFromBufferGeometry,
  editableMeshTriangleCount,
  weldEditableMesh,
} from './editable-mesh'

describe('M0-5 · EditableMesh 原型', () => {
  it('BoxGeometry 可往返，位置/索引/UV/法线保持', () => {
    const source = new BoxGeometry(0.6, 0.4, 0.2)
    const mesh = editableMeshFromBufferGeometry(source)

    expect(editableMeshTriangleCount(mesh)).toBe(12)
    expect(mesh.positions.length).toBe(source.getAttribute('position').count * 3)
    expect(mesh.uvs?.length).toBe(source.getAttribute('position').count * 2)
    expect(mesh.normals?.length).toBe(source.getAttribute('position').count * 3)

    const roundTrip = bufferGeometryFromEditableMesh(mesh)
    const position = roundTrip.getAttribute('position')
    expect(position.count).toBe(source.getAttribute('position').count)
    expect(roundTrip.index?.count).toBe(source.index?.count)
    expect(roundTrip.getAttribute('uv').itemSize).toBe(2)
    expect(roundTrip.getAttribute('normal').itemSize).toBe(3)
  })

  it('无索引几何也能转换并补出索引', () => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3))

    const mesh = editableMeshFromBufferGeometry(geometry)
    expect(mesh.indices.length).toBe(3)
    expect(Array.from(mesh.indices)).toEqual([0, 1, 2])
    expect(mesh.uvs).toBeNull()
    expect(mesh.normals).toBeNull()
  })

  it('faceSlots 从 geometry groups 读取并按连续槽还原', () => {
    const geometry = new BoxGeometry(1, 1, 1)
    geometry.clearGroups()
    geometry.addGroup(0, 18, 0)
    geometry.addGroup(18, 18, 1)

    const mesh = editableMeshFromBufferGeometry(geometry)
    expect(mesh.faceSlots).not.toBeNull()
    expect(Array.from(mesh.faceSlots!)).toEqual([0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1])

    const roundTrip = bufferGeometryFromEditableMesh(mesh)
    expect(roundTrip.groups.map((group) => group.materialIndex)).toEqual([0, 1])
    expect(roundTrip.groups.map((group) => group.count)).toEqual([18, 18])
  })

  it('焊接重复顶点：位置+UV 相同的顶点合并，UV seam 不合并', () => {
    const geometry = new BufferGeometry()
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0], 3),
    )
    geometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 2))
    geometry.setIndex([0, 1, 2, 3, 4, 5])

    const welded = weldEditableMesh(editableMeshFromBufferGeometry(geometry))
    expect(welded.positions.length / 3).toBe(3)
    expect(editableMeshTriangleCount(welded)).toBe(2)
  })

  it('UV seam 顶点保留为两份，不破坏贴图', () => {
    const geometry = new BufferGeometry()
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0], 3),
    )
    geometry.setAttribute(
      'uv',
      new Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0.5, 0.5, 0.5, 0, 0, 0.5], 2),
    )
    geometry.setIndex([0, 1, 2, 3, 4, 5])

    const welded = weldEditableMesh(editableMeshFromBufferGeometry(geometry))
    expect(welded.positions.length / 3).toBe(6)
  })

  it('超过 20k 三角面时拒绝', () => {
    expect(() => assertEditableMeshLimit(EDITABLE_MESH_MAX_TRIANGLES)).not.toThrow()
    expect(() => assertEditableMeshLimit(EDITABLE_MESH_MAX_TRIANGLES + 1)).toThrow(
      EditableMeshLimitError,
    )
  })
})
