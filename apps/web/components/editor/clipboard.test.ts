import {
  createDefaultScene,
  createIdentityTransform,
  createSceneId,
  parseScene,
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
    const parsed = parseScene(payload.scene)
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.nodes).toHaveLength(1)
      expect(parsed.data.nodes[0].id).toBe(mesh.id)
      expect(parsed.data.nodes[0].parentId).toBeNull()
    }
  })

  it('粘贴重新生成节点与材质 ID，并保留世界位置偏移', () => {
    const { scene, mesh } = sceneWithMesh()
    const parsed = parseScene(JSON.parse(serializeSelection(scene, [mesh.id])!).scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const paste = buildPaste(parsed.data)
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
})
