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

    expect(runtime).not.toBeNull()
    const node = wallNode(runtime!.scene)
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

    const runtime = normalizeDraftForRuntime(draft, fallback, DEFAULT_SCENE_V3_PRESENTATION)

    expect(runtime).not.toBeNull()
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('无法合成 v3 的草稿返回 null，不落入 v2 默认场景', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const draft = draftWithWall([
      { id: 'a', kind: 'door', shape: 'rect', x: 1, y: 0, width: 1, height: 2.1 },
    ])
    // 重复节点 ID 无法通过 v3 结构校验，且墙体洞口修复也无法挽救。
    draft.nodes.push({ ...draft.nodes[1]! })
    const fallback = createDefaultScene({ projectType: 'interior' })

    const runtime = normalizeDraftForRuntime(draft, fallback, DEFAULT_SCENE_V3_PRESENTATION)

    expect(runtime).toBeNull()
    expect(error).not.toHaveBeenCalled()
    warn.mockRestore()
    error.mockRestore()
  })

  it('删除节点遗留的悬空动画轨道与相机切换会被清理', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const draft = draftWithWall([
      { id: 'a', kind: 'door', shape: 'rect', x: 1, y: 0, width: 1, height: 2.1 },
    ])
    draft.animation = {
      duration: 5,
      loop: true,
      tracks: [
        {
          nodeId: 'n_wall00000000',
          property: 'position',
          keyframes: [{ time: 0, value: [0, 0, 0] }],
        },
        {
          nodeId: 'n_missing00000',
          property: 'position',
          keyframes: [{ time: 0, value: [0, 0, 0] }],
        },
      ],
      cameraCuts: [{ time: 0, cameraId: 'cam_missing0000' }],
    }
    const fallback = createDefaultScene({ projectType: 'interior' })

    const runtime = normalizeDraftForRuntime(draft, fallback, DEFAULT_SCENE_V3_PRESENTATION)

    expect(runtime).not.toBeNull()
    expect(runtime!.scene.animation?.tracks).toHaveLength(1)
    expect(runtime!.scene.animation?.tracks[0]?.nodeId).toBe('n_wall00000000')
    expect(runtime!.scene.animation?.cameraCuts ?? []).toHaveLength(0)
    expect(warn).toHaveBeenCalledWith('[snap3d-web] local draft animation pruned', {
      tracks: 1,
      cameraCuts: 1,
    })
    warn.mockRestore()
  })

  it('删除节点遗留的悬空修改器操作数会被清理', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const draft = draftWithWall([
      { id: 'a', kind: 'door', shape: 'rect', x: 1, y: 0, width: 1, height: 2.1 },
    ])
    const wall = wallNode(draft) as unknown as {
      modifiers?: unknown[]
    }
    wall.modifiers = [
      {
        id: 'mod_clip',
        type: 'clip',
        enabled: true,
        keep: 'inside',
        operandNodeId: 'n_missing00000',
      },
    ]
    const fallback = createDefaultScene({ projectType: 'interior' })

    const runtime = normalizeDraftForRuntime(draft, fallback, DEFAULT_SCENE_V3_PRESENTATION)

    expect(runtime).not.toBeNull()
    const loaded = wallNode(runtime!.scene) as unknown as { modifiers?: unknown[] } | undefined
    expect(loaded?.modifiers ?? []).toHaveLength(0)
    expect(warn).toHaveBeenCalledWith('[snap3d-web] local draft modifiers pruned', {
      modifiers: 1,
    })
    warn.mockRestore()
  })
})
