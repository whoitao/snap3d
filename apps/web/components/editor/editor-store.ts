'use client'

import { create } from 'zustand'

import type { PrimitiveGeometry } from '@snap3d/shared'
import {
  createSceneId,
  getNode,
  getNodeMap,
  type CameraNodeConfig,
  type LightNodeConfig,
  type Scene,
  type SceneEnvironment,
  type SceneMaterial,
  type SceneNode,
  type SceneTransform,
} from '@snap3d/scene'

export type EditorTool = 'translate' | 'rotate' | 'scale'
export type EditorSpace = 'world' | 'local'
export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict' | 'local'

const HISTORY_LIMIT = 100

interface PatchOptions {
  record?: boolean
}

export interface EditorState {
  scene: Scene | null
  selectedId: string | null
  /** 层级顶部的「环境」为场景级伪条目，不使用节点 id。 */
  environmentSelected: boolean
  tool: EditorTool
  space: EditorSpace
  snapEnabled: boolean
  gridVisible: boolean
  dirty: boolean
  saveStatus: SaveStatus
  past: Scene[]
  future: Scene[]
  interactionStart: Scene | null

  init: (scene: Scene, selectedId?: string | null) => void
  select: (id: string | null) => void
  selectEnvironment: () => void
  setTool: (tool: EditorTool) => void
  setSpace: (space: EditorSpace) => void
  toggleSnap: () => void
  toggleGrid: () => void
  setSaveStatus: (status: SaveStatus) => void
  markSaved: (scene?: Scene) => void

  applyScene: (next: Scene, options?: PatchOptions) => void
  addNodes: (nodes: SceneNode[], options?: { select?: string; record?: boolean }) => void
  patchNode: (id: string, patch: Record<string, unknown>, options?: PatchOptions) => void
  setName: (id: string, name: string, options?: PatchOptions) => void
  setTransform: (id: string, transform: SceneTransform, options?: PatchOptions) => void
  /** 分组锁定会同步到全部后代，避免逐个解锁/锁定。 */
  setLocked: (id: string, locked: boolean, options?: PatchOptions) => void
  setGeometry: (id: string, geometry: PrimitiveGeometry, options?: PatchOptions) => void
  setMaterialRef: (id: string, materialId: string | null, options?: PatchOptions) => void
  setLight: (id: string, patch: Partial<LightNodeConfig>, options?: PatchOptions) => void
  setCamera: (id: string, patch: Partial<CameraNodeConfig>, options?: PatchOptions) => void
  setParent: (id: string, parentId: string | null) => void
  removeNode: (id: string) => void
  duplicateNode: (id: string) => string | null
  moveNode: (id: string, direction: -1 | 1) => void

  upsertMaterial: (id: string, material: SceneMaterial, options?: PatchOptions) => void
  patchMaterial: (id: string, patch: Partial<SceneMaterial>, options?: PatchOptions) => void
  /** 删除场景材质，引用它的网格回落到默认材质。 */
  removeMaterial: (id: string) => void
  /** 按节点改材质：材质被多个网格共用时先克隆，保证各网格参数互不影响。 */
  patchNodeMaterial: (nodeId: string, patch: Partial<SceneMaterial>, options?: PatchOptions) => void
  setEnvironment: (environment: SceneEnvironment, options?: PatchOptions) => void

  beginInteraction: () => void
  endInteraction: () => void
  undo: () => void
  redo: () => void
}

function touch(scene: Scene): Scene {
  return {
    ...scene,
    meta: { ...scene.meta, updatedAt: new Date().toISOString() },
  }
}

function pushHistory(state: EditorState, scene: Scene): Pick<EditorState, 'past' | 'future'> {
  return {
    past: [...state.past, scene].slice(-HISTORY_LIMIT),
    future: [],
  }
}

function replaceNode(scene: Scene, id: string, transform: (node: SceneNode) => SceneNode): Scene {
  return touch({
    ...scene,
    nodes: scene.nodes.map((node) => (node.id === id ? transform(node) : node)),
  })
}

export const useEditorStore = create<EditorState>((set, get) => {
  const commit = (next: Scene, options?: PatchOptions) => {
    const state = get()
    const record = options?.record ?? true

    set({
      scene: next,
      dirty: true,
      saveStatus: 'dirty',
      ...(record ? pushHistory(state, state.scene ?? next) : {}),
    })
  }

  return {
    scene: null,
    selectedId: null,
    environmentSelected: false,
    tool: 'translate',
    space: 'world',
    snapEnabled: true,
    gridVisible: true,
    dirty: false,
    saveStatus: 'saved',
    past: [],
    future: [],
    interactionStart: null,

    init: (scene, selectedId = null) =>
      set({
        scene,
        selectedId: selectedId && getNode(scene, selectedId) ? selectedId : null,
        environmentSelected: false,
        dirty: false,
        saveStatus: 'saved',
        past: [],
        future: [],
        interactionStart: null,
      }),

    select: (id) => set({ selectedId: id, environmentSelected: false }),
    selectEnvironment: () => set({ selectedId: null, environmentSelected: true }),
    setTool: (tool) => set({ tool }),
    setSpace: (space) => set({ space }),
    toggleSnap: () => set((state) => ({ snapEnabled: !state.snapEnabled })),
    toggleGrid: () => set((state) => ({ gridVisible: !state.gridVisible })),
    setSaveStatus: (saveStatus) => set({ saveStatus }),
    markSaved: (scene) =>
      set((state) => ({
        ...(scene ? { scene } : {}),
        dirty: false,
        saveStatus: 'saved',
        past: state.past,
        future: state.future,
      })),

    applyScene: (next, options) => commit(next, options),

    addNodes: (nodes, options = {}) => {
      const state = get()
      if (!state.scene) return

      const next = touch({ ...state.scene, nodes: [...state.scene.nodes, ...nodes] })
      commit(next, { record: options.record ?? true })

      if (options.select) set({ selectedId: options.select, environmentSelected: false })
    },

    patchNode: (id, patch, options) => {
      const state = get()
      if (!state.scene) return

      const next = replaceNode(state.scene, id, (node) => ({ ...node, ...patch }) as SceneNode)
      commit(next, options)
    },

    setName: (id, name, options) => get().patchNode(id, { name }, options),

    setTransform: (id, transform, options) => get().patchNode(id, { transform }, options),

    setLocked: (id, locked, options) => {
      const state = get()
      if (!state.scene) return

      const targets = new Set<string>([id])
      const root = getNode(state.scene, id)
      if (root?.type === 'group') {
        const queue = [id]
        while (queue.length > 0) {
          const parentId = queue.shift()!
          for (const node of state.scene.nodes) {
            if (node.parentId !== parentId || targets.has(node.id)) continue
            targets.add(node.id)
            if (node.type === 'group') queue.push(node.id)
          }
        }
      }

      const next = touch({
        ...state.scene,
        nodes: state.scene.nodes.map((node) => (targets.has(node.id) ? { ...node, locked } : node)),
      })
      commit(next, options)
    },

    setGeometry: (id, geometry, options) => get().patchNode(id, { geometry }, options),

    setMaterialRef: (id, materialId, options) => get().patchNode(id, { materialId }, options),

    setLight: (id, patch, options) => {
      const node = get().scene ? getNode(get().scene!, id) : null
      if (!node || node.type !== 'light') return
      get().patchNode(id, { light: { ...node.light, ...patch } }, options)
    },

    setCamera: (id, patch, options) => {
      const node = get().scene ? getNode(get().scene!, id) : null
      if (!node || node.type !== 'camera') return
      get().patchNode(id, { camera: { ...node.camera, ...patch } }, options)
    },

    setParent: (id, parentId) => {
      const state = get()
      if (!state.scene) return
      const node = getNode(state.scene, id)
      if (!node) return

      commit(replaceNode(state.scene, id, (current) => ({ ...current, parentId })))
    },

    removeNode: (id) => {
      const state = get()
      if (!state.scene) return

      const removed = new Set<string>([id])
      let changed = true
      while (changed) {
        changed = false
        for (const node of state.scene.nodes) {
          if (node.parentId && removed.has(node.parentId) && !removed.has(node.id)) {
            removed.add(node.id)
            changed = true
          }
        }
      }

      const next = touch({
        ...state.scene,
        nodes: state.scene.nodes.filter((node) => !removed.has(node.id)),
      })
      commit(next)
      if (state.selectedId && removed.has(state.selectedId)) set({ selectedId: null })
    },

    duplicateNode: (id) => {
      const state = get()
      if (!state.scene) return null

      const root = getNode(state.scene, id)
      if (!root) return null

      const map = new Map<string, string>()
      const subtree: SceneNode[] = []
      // 材质也要复制：新节点引用独立材质，避免改副本影响原对象。
      const materialMap = new Map<string, string>()
      const clonedMaterials: Record<string, SceneMaterial> = {}
      const collect = (nodeId: string, parentId: string | null) => {
        const node = getNode(state.scene!, nodeId)
        if (!node) return
        const cloneId = `${node.type === 'camera' ? 'cam' : 'n'}_${Math.random()
          .toString(36)
          .slice(2, 14)
          .padEnd(12, '0')}`
        const cloned = structuredClone(node) as SceneNode
        cloned.id = cloneId
        cloned.parentId = parentId
        if (cloned.type === 'mesh' && cloned.materialId) {
          const source = state.scene!.materials[cloned.materialId]
          if (source) {
            let cloneMaterialId = materialMap.get(cloned.materialId)
            if (!cloneMaterialId) {
              cloneMaterialId = createSceneId('mat')
              materialMap.set(cloned.materialId, cloneMaterialId)
              clonedMaterials[cloneMaterialId] = structuredClone(source)
            }
            cloned.materialId = cloneMaterialId
          }
        }
        if (nodeId === id) {
          cloned.name = `${node.name} 副本`.slice(0, 120)
          cloned.transform = {
            ...cloned.transform,
            position: [
              cloned.transform.position[0] + 0.1,
              cloned.transform.position[1],
              cloned.transform.position[2] + 0.1,
            ],
          }
        }
        subtree.push(cloned)
        map.set(nodeId, cloneId)
        for (const child of state.scene!.nodes.filter((item) => item.parentId === nodeId)) {
          collect(child.id, cloneId)
        }
      }

      collect(id, root.parentId)
      if (subtree.length === 0) return null

      commit(
        touch({
          ...state.scene,
          materials: { ...state.scene.materials, ...clonedMaterials },
          nodes: [...state.scene.nodes, ...subtree],
        }),
      )
      const rootId = map.get(id) ?? null
      if (rootId) set({ selectedId: rootId, environmentSelected: false })
      return rootId
    },

    moveNode: (id, direction) => {
      const state = get()
      if (!state.scene) return
      const node = getNode(state.scene, id)
      if (!node) return

      const siblings = state.scene.nodes.filter((item) => item.parentId === node.parentId)
      const index = siblings.findIndex((item) => item.id === id)
      const target = index + direction
      if (index < 0 || target < 0 || target >= siblings.length) return

      const targetId = siblings[target].id
      const nodes = [...state.scene.nodes]
      const a = nodes.findIndex((item) => item.id === id)
      const b = nodes.findIndex((item) => item.id === targetId)
      ;[nodes[a], nodes[b]] = [nodes[b], nodes[a]]

      commit(touch({ ...state.scene, nodes }))
    },

    upsertMaterial: (id, material, options) => {
      const state = get()
      if (!state.scene) return
      commit(
        touch({ ...state.scene, materials: { ...state.scene.materials, [id]: material } }),
        options,
      )
    },

    patchMaterial: (id, patch, options) => {
      const state = get()
      if (!state.scene) return
      const existing = state.scene.materials[id]
      if (!existing) return
      commit(
        touch({
          ...state.scene,
          materials: { ...state.scene.materials, [id]: { ...existing, ...patch } },
        }),
        options,
      )
    },

    removeMaterial: (id) => {
      const state = get()
      if (!state.scene?.materials[id]) return
      const materials = { ...state.scene.materials }
      delete materials[id]
      const fallbackId =
        Object.entries(materials).find(([, material]) => material.sourceMaterialId === null)?.[0] ??
        null
      const nodes = state.scene.nodes.map((item) =>
        item.type === 'mesh' && item.materialId === id ? { ...item, materialId: fallbackId } : item,
      )
      commit(touch({ ...state.scene, materials, nodes }))
    },

    patchNodeMaterial: (nodeId, patch, options) => {
      const state = get()
      if (!state.scene) return
      const node = getNode(state.scene, nodeId)
      if (!node || node.type !== 'mesh' || !node.materialId) return
      const materialId = node.materialId
      const existing = state.scene.materials[materialId]
      if (!existing) return

      const shared = state.scene.nodes.some(
        (item) => item.id !== nodeId && item.type === 'mesh' && item.materialId === materialId,
      )
      if (!shared) {
        get().patchMaterial(materialId, patch, options)
        return
      }

      const clonedId = createSceneId('mat')
      commit(
        touch({
          ...state.scene,
          nodes: state.scene.nodes.map((item) =>
            item.id === nodeId ? { ...item, materialId: clonedId } : item,
          ),
          materials: {
            ...state.scene.materials,
            [clonedId]: { ...existing, ...patch },
          },
        }),
        options,
      )
    },

    setEnvironment: (environment, options) => {
      const state = get()
      if (!state.scene) return
      commit(touch({ ...state.scene, environment }), options)
    },

    beginInteraction: () => {
      const state = get()
      if (!state.scene || state.interactionStart) return
      set({ interactionStart: state.scene })
    },

    endInteraction: () => {
      const state = get()
      if (!state.interactionStart || !state.scene) return

      const changed = state.interactionStart !== state.scene
      set({
        interactionStart: null,
        ...(changed
          ? {
              past: [...state.past, state.interactionStart].slice(-HISTORY_LIMIT),
              future: [],
              dirty: true,
              saveStatus: 'dirty',
            }
          : {}),
      })
    },

    undo: () => {
      const state = get()
      const previous = state.past[state.past.length - 1]
      if (!previous || !state.scene) return

      set({
        scene: previous,
        past: state.past.slice(0, -1),
        future: [state.scene, ...state.future],
        dirty: true,
        saveStatus: 'dirty',
        interactionStart: null,
      })
    },

    redo: () => {
      const state = get()
      const next = state.future[0]
      if (!next || !state.scene) return

      set({
        scene: next,
        past: [...state.past, state.scene].slice(-HISTORY_LIMIT),
        future: state.future.slice(1),
        dirty: true,
        saveStatus: 'dirty',
        interactionStart: null,
      })
    },
  }
})

export function selectNodeMap(scene: Scene | null): Map<string, SceneNode> {
  return scene ? getNodeMap(scene) : new Map()
}
