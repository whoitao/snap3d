import {
  DEFAULT_SCENE_V3_PRESENTATION,
  createDefaultScene,
  type Scene,
  type SceneNode,
} from '@snap3d/scene'
import { describe, expect, it, vi } from 'vitest'

import { normalizeDraftForRuntime } from './normalize-draft'

function draftWithWall(openings: unknown[]): Scene {
  const scene = createDefaultScene({ projectType: 'interior' })
  scene.nodes.push({
    id: 'n_wall00000000',
    type: 'mesh',
    name: '墙体',
    parentId: null,
    transform: { position: [0, 1.5, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    locked: false,
    geometry: {
      kind: 'procedural',
      shape: 'wall',
      params: { width: 4, height: 3, thickness: 0.2, archSegments: 16 },
      openings,
    },
    materialId: 'mat_default0000',
    castShadow: true,
    receiveShadow: true,
  } as SceneNode)
  return { ...scene, schemaVersion: 2 }
}

function wallNode(scene: Scene) {
  return scene.nodes.find((node) => node.type === 'mesh' && node.id === 'n_wall00000000')
}

describe('本地草稿墙体兜底', () => {
  it('非法洞口修复后仍载入墙体，而不是回退默认场景', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const draft = draftWithWall([
      { id: 'a', kind: 'window', shape: 'rect', x: 1, y: 1, width: 1, height: 1 },
      { id: 'b', kind: 'window', shape: 'rect', x: 1, y: 1, width: 1, height: 1 },
    ])
    const fallback = createDefaultScene({ projectType: 'interior' })

    const runtime = normalizeDraftForRuntime(draft, fallback, DEFAULT_SCENE_V3_PRESENTATION)

    const node = wallNode(runtime.scene)
    expect(node?.type).toBe('mesh')
    if (
      node?.type !== 'mesh' ||
      node.geometry.kind !== 'procedural' ||
      node.geometry.shape !== 'wall'
    ) {
      throw new Error('墙体草稿没有载入')
    }
    expect(node.geometry.openings).toHaveLength(1)
    expect(warn).toHaveBeenCalledWith('[snap3d-web] local draft wall openings repaired', {
      walls: 1,
      droppedOpenings: 1,
    })
    warn.mockRestore()
  })

  it('合法草稿不触发修复日志', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const draft = draftWithWall([
      { id: 'a', kind: 'door', shape: 'rect', x: 1, y: 0, width: 1, height: 2.1 },
    ])
    const fallback = createDefaultScene({ projectType: 'interior' })

    normalizeDraftForRuntime(draft, fallback, DEFAULT_SCENE_V3_PRESENTATION)

    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })
})
