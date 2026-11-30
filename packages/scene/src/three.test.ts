import { validateBytes } from 'gltf-validator'
import { describe, expect, it } from 'vitest'

import { createDefaultScene, createSceneId, exportSceneToGlb, type Scene } from './index'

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
})
