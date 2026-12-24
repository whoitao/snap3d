import {
  createDefaultScene,
  createIdentityTransform,
  createSceneId,
  parseSceneV3,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import { buildPaste, CLIPBOARD_VERSION, serializeSelection } from './clipboard'

function sceneWithMesh() {
  const scene = createDefaultScene({ projectType: 'interior' })
  const materialId = Object.keys(scene.materials)[0]
  const mesh: Extract<SceneNode, { type: 'mesh' }> = {
    id: createSceneId('n'),
    type: 'mesh',
    name: 'Box',
    parentId: null,
    transform: createIdentityTransform([1, 0.5, 2]),
    geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
    materialId,
    castShadow: false,
    receiveShadow: false,
    visible: true,
    locked: false,
  }
  return { scene: { ...scene, nodes: [...scene.nodes, mesh] }, mesh }
}

describe('clipboard', () => {
  it('序列化结果带版本号，并能通过 parseScene 校验', () => {
    const { scene, mesh } = sceneWithMesh()
    const text = serializeSelection(scene, [mesh.id])
    expect(text).not.toBeNull()

    const payload = JSON.parse(text!) as { version: number; scene: unknown }
    expect(payload.version).toBe(CLIPBOARD_VERSION)
    const parsed = parseSceneV3(payload.scene)
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.nodes).toHaveLength(1)
      expect(parsed.data.nodes[0].id).toBe(mesh.id)
      expect(parsed.data.nodes[0].parentId).toBeNull()
    }
  })

  it('粘贴重新生成节点与材质 ID，并保留世界位置偏移', () => {
    const { scene, mesh } = sceneWithMesh()
    const parsed = parseSceneV3(JSON.parse(serializeSelection(scene, [mesh.id])!).scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const paste = buildPaste(parsed.data as unknown as Scene)
    expect(paste.nodes).toHaveLength(1)
    expect(paste.rootIds).toHaveLength(1)
    const pasted = paste.nodes[0]
    expect(pasted.id).not.toBe(mesh.id)
    expect(pasted.parentId).toBeNull()
    expect(pasted.transform.position).toEqual([1.1, 0.5, 2.1])
    if (pasted.type === 'mesh') {
      expect(pasted.materialId).not.toBe(mesh.materialId)
      expect(paste.materials[pasted.materialId!]).toBeTruthy()
    }
  })

  it('空选区不生成剪贴板', () => {
    const { scene } = sceneWithMesh()
    expect(serializeSelection(scene, [])).toBeNull()
  })

  it('粘贴时重映射裁剪操作数，并把选区外的操作数一并带入', () => {
    const { scene, mesh } = sceneWithMesh()
    const materialId = Object.keys(scene.materials)[0]
    const clipBox: Extract<SceneNode, { type: 'mesh' }> = {
      id: 'n_clipbox01',
      type: 'mesh',
      name: 'ClipBox',
      parentId: null,
      transform: createIdentityTransform([2, 0.5, 2]),
      geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
      materialId,
      castShadow: false,
      receiveShadow: false,
      visible: true,
      locked: false,
    }
    const clipped = {
      ...mesh,
      id: createSceneId('n'),
      name: 'Clipped',
      modifiers: [
        { id: 'mod_clip', type: 'clip', enabled: true, keep: 'inside', operandNodeId: clipBox.id },
      ],
    } as unknown as SceneNode
    const source = {
      ...scene,
      nodes: [...scene.nodes.map((node) => (node.id === mesh.id ? clipped : node)), clipBox],
    }
    const parsed = parseSceneV3(JSON.parse(serializeSelection(source, [clipped.id])!).scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const paste = buildPaste(parsed.data as unknown as Scene)
    expect(paste.nodes).toHaveLength(2)
    const pastedClipped = paste.nodes.find((node) => node.name === 'Clipped')!
    const pastedBox = paste.nodes.find((node) => node.name === 'ClipBox')!
    expect(pastedBox.id).not.toBe(clipBox.id)
    const modifiers = (
      pastedClipped as unknown as { modifiers?: Array<{ operandNodeId?: string }> }
    ).modifiers
    expect(modifiers?.[0]?.operandNodeId).toBe(pastedBox.id)
  })
})
