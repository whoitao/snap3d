import { describe, expect, it } from 'vitest'

import {
  createDefaultScene,
  createSceneId,
  createTemplateScene,
  normalizeScene,
  parseScene,
  type Scene,
} from './index'

function addBox(scene: Scene, name: string, position: [number, number, number]): Scene {
  return {
    ...scene,
    nodes: [
      ...scene.nodes,
      {
        id: createSceneId('n'),
        type: 'mesh',
        name,
        parentId: null,
        transform: { position, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
        materialId: Object.keys(scene.materials)[0] ?? null,
        visible: true,
        locked: false,
        castShadow: true,
        receiveShadow: true,
      },
    ],
  }
}

describe('Scene Schema（当前 v2）', () => {
  it('默认场景通过校验并包含相机、默认材质与渲染扩展位', () => {
    const scene = createDefaultScene({ projectType: 'generic' })
    const parsed = parseScene(scene)

    expect(parsed.success).toBe(true)
    expect(scene.schemaVersion).toBe(2)
    expect(scene.rendering.ground.enabled).toBe(true)
    expect(scene.rendering.shadows.mapSize).toBe(1024)
    expect(scene.nodes.some((node) => node.type === 'camera')).toBe(true)
    expect(Object.keys(scene.materials).length).toBeGreaterThan(0)
    expect(scene.units).toBe('m')
  })

  it('拒绝循环父子关系与悬空材质', () => {
    const base = createDefaultScene({ projectType: 'generic' })
    const scene = addBox(base, '方块', [0, 0.5, 0])
    const mesh = scene.nodes.find((node) => node.type === 'mesh')!

    const dangling: Scene = {
      ...scene,
      nodes: scene.nodes.map((node) =>
        node.id === mesh.id ? { ...mesh, materialId: 'mat_missing0000' } : node,
      ),
    }
    expect(parseScene(dangling).success).toBe(false)

    const groupA = {
      id: createSceneId('n'),
      type: 'group' as const,
      name: 'A',
      parentId: createSceneId('n'),
      transform: {
        position: [0, 0, 0] as [number, number, number],
        rotation: [0, 0, 0, 1] as [number, number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      },
      visible: true,
      locked: false,
    }
    const cyclic = {
      ...scene,
      nodes: [
        ...scene.nodes,
        groupA,
        {
          ...groupA,
          id: groupA.parentId!,
          name: 'B',
          parentId: groupA.id,
        },
      ],
    }
    expect(parseScene(cyclic).success).toBe(false)
  })

  it('修复 M5 的极简场景：v1 入参升级为 v2 并补齐相机', () => {
    const scene = normalizeScene({ schemaVersion: 1, nodes: [] })

    expect(scene.schemaVersion).toBe(2)
    expect(scene.rendering.shadows.enabled).toBe(true)
    expect(scene.nodes.some((node) => node.type === 'camera')).toBe(true)
    expect(scene.editor.activeCameraId).not.toBeNull()
  })
})

describe('M7 模板场景', () => {
  it.each(['generic', 'appliance', 'interior'] as const)(
    '%s 模板通过 Scene 校验且包含可见网格',
    (code) => {
      const scene = createTemplateScene(code, { now: new Date('2026-01-01T00:00:00Z') })
      const parsed = parseScene(scene)

      expect(parsed.success).toBe(true)
      expect(scene.projectType).toBe(code)
      expect(scene.nodes.some((node) => node.type === 'mesh' && node.visible)).toBe(true)
      expect(scene.nodes.some((node) => node.type === 'camera')).toBe(true)
    },
  )
})
