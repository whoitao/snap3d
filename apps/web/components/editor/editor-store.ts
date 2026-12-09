'use client'

import { create } from 'zustand'
import * as THREE from 'three'

import type { EditableGeometry } from '@snap3d/shared'
import {
  createIdentityTransform,
  createSceneId,
  getNode,
  getNodeMap,
  type CameraNodeConfig,
  type LightNodeConfig,
  type Scene,
  type SceneEnvironment,
  type SceneMaterial,
  type SceneNode,
  type SceneRendering,
  type SceneTransform,
} from '@snap3d/scene'

import {
  buildWorldMatrices,
  composeTransformMatrix,
  decomposeWorldTransform,
  topLevelSelectionIds,
} from './align-distribute'
import type { EditorViewSnapshot } from './editor-view'

export type EditorTool = 'translate' | 'rotate' | 'scale'
export type EditorSpace = 'world' | 'local'
export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict' | 'local'
export type EditorViewCommand = 'top' | 'front' | 'right' | 'iso' | 'fit-all' | 'fit-selection'

const HISTORY_LIMIT = 100

interface PatchOptions {
  record?: boolean
}

interface HistorySnapshot {
  scene: Scene
  selectedIds: string[]
  selectedId: string | null
  environmentSelected: boolean
}

export interface EditorState {
  scene: Scene | null
  /** 多选集合；selectedId 保留为主选中项，兼容现有单选取值。 */
  selectedIds: ReadonlySet<string>
  selectedId: string | null
  selectionAnchorId: string | null
  /** 层级顶部的「环境」为场景级伪条目，不使用节点 id。 */
  environmentSelected: boolean
  tool: EditorTool
  space: EditorSpace
  snapEnabled: boolean
  gridVisible: boolean
  dirty: boolean
  saveStatus: SaveStatus
  /** 最近一秒实测帧率；用于后处理掉帧提示，不参与场景持久化。 */
  frameRate: number
  /** 看穿模式：主视图临时使用该相机节点的 POV，不修改活动相机。 */
  lookThroughId: string | null
  /** 曲线管绘制：画布被 HTML 拾取层覆盖，暂停选择/轨道旋转。 */
  sweepDrawActive: boolean
  /** 曲线管支点手柄；单选曲线管时由 Inspector 打开。 */
  editingSweepPoints: boolean
  /** 轴视图 / Fit 命令；nonce 保证同一命令可重复触发。 */
  viewCommand: { type: EditorViewCommand; nonce: number } | null
  /** 书签跳转等任意视角命令；不写入活动相机。 */
  poseCommand: { view: EditorViewSnapshot; nonce: number } | null
  /** 书签跳转后暂停「视角自动回写活动相机」，直到下一次主动切换视图。 */
  viewPinned: boolean
  past: HistorySnapshot[]
  future: HistorySnapshot[]
  interactionStart: Scene | null

  init: (scene: Scene, selectedId?: string | null) => void
  select: (id: string | null) => void
  toggleSelected: (id: string) => void
  selectRange: (ids: readonly string[], primary?: string | null) => void
  selectMany: (ids: readonly string[], primary?: string | null) => void
  clearSelection: () => void
  selectEnvironment: () => void
  setTool: (tool: EditorTool) => void
  setSpace: (space: EditorSpace) => void
  toggleSnap: () => void
  toggleGrid: () => void
  setSaveStatus: (status: SaveStatus) => void
  setFrameRate: (fps: number) => void
  markSaved: (scene?: Scene) => void

  applyScene: (next: Scene, options?: PatchOptions) => void
  addNodes: (nodes: SceneNode[], options?: { select?: string; record?: boolean }) => void
  patchNode: (id: string, patch: Record<string, unknown>, options?: PatchOptions) => void
  /** 一次批量更新多个节点，只提交一条历史。 */
  patchNodes: (
    ids: readonly string[],
    updater: (node: SceneNode) => SceneNode | null,
    options?: PatchOptions,
  ) => void
  setName: (id: string, name: string, options?: PatchOptions) => void
  setTransform: (id: string, transform: SceneTransform, options?: PatchOptions) => void
  /** 一次写入多个节点的变换，只提交一条历史（多选 gizmo / 对齐分布）。 */
  setTransforms: (
    items: ReadonlyArray<{ id: string; transform: SceneTransform }>,
    options?: PatchOptions,
  ) => void
  setSnapStep: (kind: 'translate' | 'rotate' | 'scale', value: number) => void
  /** 分组锁定会同步到全部后代，避免逐个解锁/锁定。 */
  setLocked: (id: string, locked: boolean, options?: PatchOptions) => void
  setLockedMany: (ids: readonly string[], locked: boolean, options?: PatchOptions) => void
  setGeometry: (id: string, geometry: EditableGeometry, options?: PatchOptions) => void
  setMaterialRef: (id: string, materialId: string | null, options?: PatchOptions) => void
  setLight: (id: string, patch: Partial<LightNodeConfig>, options?: PatchOptions) => void
  setCamera: (id: string, patch: Partial<CameraNodeConfig>, options?: PatchOptions) => void
  setActiveCamera: (id: string | null, options?: PatchOptions) => void
  setRendering: (rendering: SceneRendering, options?: PatchOptions) => void
  setLookThrough: (id: string | null) => void
  setSweepDrawActive: (active: boolean) => void
  setEditingSweepPoints: (editing: boolean) => void
  requestView: (type: EditorViewCommand) => void
  requestPose: (view: EditorViewSnapshot) => void
  setParent: (id: string, parentId: string | null) => void
  removeNode: (id: string) => void
  removeNodes: (ids: readonly string[]) => void
  /** 把选中节点收进一个新组，保留各自世界位置；成功返回组 id。 */
  groupNodes: (ids: readonly string[], name: string) => string | null
  /** 解组：按世界矩阵把子节点重新挂到组的父级，返回子节点 id。 */
  ungroupNode: (id: string) => string[] | null
  /** 粘贴/导入用：一次写入节点与材质并切换选中，只提交一条历史。 */
  insertNodes: (
    nodes: readonly SceneNode[],
    materials: Readonly<Record<string, SceneMaterial>>,
    selectIds?: readonly string[],
  ) => void
  duplicateNode: (id: string) => string | null
  moveNode: (id: string, direction: -1 | 1) => void

  upsertMaterial: (id: string, material: SceneMaterial, options?: PatchOptions) => void
  patchMaterial: (id: string, patch: Partial<SceneMaterial>, options?: PatchOptions) => void
  /** 删除场景材质，引用它的网格回落到默认材质。 */
  removeMaterial: (id: string) => void
  /** 按节点改材质：材质被多个网格共用时先克隆，保证各网格参数互不影响。 */
  patchNodeMaterial: (nodeId: string, patch: Partial<SceneMaterial>, options?: PatchOptions) => void
  patchNodesMaterial: (
    nodeIds: readonly string[],
    patch: Partial<SceneMaterial>,
    options?: PatchOptions,
  ) => void
  /** 按“每个材质现有值”计算补丁，用于嵌套字段（如逐通道 UV 变换），避免覆盖同级通道。 */
  updateNodeMaterials: (
    nodeIds: readonly string[],
    update: (material: SceneMaterial) => Partial<SceneMaterial>,
    options?: PatchOptions,
  ) => void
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

function snapshot(state: EditorState, scene: Scene): HistorySnapshot {
  return {
    scene,
    selectedIds: [...state.selectedIds],
    selectedId: state.selectedId,
    environmentSelected: state.environmentSelected,
  }
}

function pushHistory(state: EditorState, scene: Scene): Pick<EditorState, 'past' | 'future'> {
  return {
    past: [...state.past, snapshot(state, scene)].slice(-HISTORY_LIMIT),
    future: [],
  }
}

function replaceNode(scene: Scene, id: string, transform: (node: SceneNode) => SceneNode): Scene {
  return touch({
    ...scene,
    nodes: scene.nodes.map((node) => (node.id === id ? transform(node) : node)),
  })
}

/**
 * 复制节点时的数字递增命名：`桌子` → `桌子1`、`桌子2`。
 * 源名称已带数字后缀（如 `桌子2`）时，以去掉后缀的基名继续递增，避免出现 `桌子21`。
 */
function nextCopyName(name: string, used: Set<string>): string {
  const base = name.replace(/[\s._-]*\d+$/, '') || name
  let index = 1
  while (used.has(`${base}${index}`)) index += 1
  return `${base}${index}`.slice(0, 120)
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

  const resolvePrimary = (ids: ReadonlySet<string>, primary?: string | null) => {
    if (primary && ids.has(primary)) return primary
    const first = ids.values().next()
    return first.done ? null : first.value
  }

  const selectionState = (
    ids: Iterable<string>,
    primary?: string | null,
    anchor?: string | null,
  ) => {
    const selectedIds = new Set(ids)
    const selectedId = resolvePrimary(selectedIds, primary)
    return {
      selectedIds,
      selectedId,
      selectionAnchorId: anchor === undefined ? selectedId : anchor,
      environmentSelected: false,
      editingSweepPoints: false,
    }
  }

  return {
    scene: null,
    selectedIds: new Set<string>(),
    selectedId: null,
    selectionAnchorId: null,
    environmentSelected: false,
    tool: 'translate',
    space: 'world',
    snapEnabled: true,
    gridVisible: true,
    dirty: false,
    saveStatus: 'saved',
    frameRate: 60,
    lookThroughId: null,
    sweepDrawActive: false,
    editingSweepPoints: false,
    viewCommand: null,
    poseCommand: null,
    viewPinned: false,
    past: [],
    future: [],
    interactionStart: null,

    init: (scene, selectedId = null) => {
      const nextSelectedId = selectedId && getNode(scene, selectedId) ? selectedId : null
      set({
        scene,
        selectedIds: nextSelectedId ? new Set([nextSelectedId]) : new Set(),
        selectedId: nextSelectedId,
        selectionAnchorId: nextSelectedId,
        environmentSelected: false,
        dirty: false,
        saveStatus: 'saved',
        lookThroughId: null,
        sweepDrawActive: false,
        editingSweepPoints: false,
        viewCommand: null,
        poseCommand: null,
        past: [],
        future: [],
        interactionStart: null,
      })
    },

    select: (id) =>
      set(
        id
          ? selectionState([id], id)
          : {
              selectedIds: new Set<string>(),
              selectedId: null,
              selectionAnchorId: null,
              environmentSelected: false,
            },
      ),

    toggleSelected: (id) => {
      const state = get()
      const next = new Set(state.selectedIds)
      let primary = state.selectedId
      if (next.has(id)) {
        next.delete(id)
        if (primary === id) primary = resolvePrimary(next, null)
      } else {
        next.add(id)
        primary = id
      }
      set(selectionState(next, primary, id))
    },

    selectRange: (ids, primary) => set(selectionState(ids, primary, get().selectionAnchorId)),

    selectMany: (ids, primary) => set(selectionState(ids, primary)),

    clearSelection: () => get().select(null),

    selectEnvironment: () =>
      set({
        selectedIds: new Set<string>(),
        selectedId: null,
        selectionAnchorId: null,
        environmentSelected: true,
      }),
    setTool: (tool) => set({ tool }),
    setSpace: (space) => set({ space }),
    toggleSnap: () => set((state) => ({ snapEnabled: !state.snapEnabled })),
    toggleGrid: () => set((state) => ({ gridVisible: !state.gridVisible })),
    setSaveStatus: (saveStatus) => set({ saveStatus }),
    setFrameRate: (frameRate) =>
      set((state) => (state.frameRate === frameRate ? state : { frameRate })),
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

      if (options.select) get().select(options.select)
    },

    patchNode: (id, patch, options) => {
      const state = get()
      if (!state.scene) return

      const next = replaceNode(state.scene, id, (node) => ({ ...node, ...patch }) as SceneNode)
      commit(next, options)
    },

    patchNodes: (ids, updater, options) => {
      const state = get()
      if (!state.scene) return
      const targets = new Set(ids)
      if (targets.size === 0) return

      let changed = false
      const nodes = state.scene.nodes.map((node) => {
        if (!targets.has(node.id)) return node
        const next = updater(node)
        if (!next || next === node) return node
        changed = true
        return next
      })
      if (!changed) return

      commit(touch({ ...state.scene, nodes }), options)
    },

    setName: (id, name, options) => get().patchNode(id, { name }, options),

    setTransform: (id, transform, options) => get().patchNode(id, { transform }, options),

    setTransforms: (items, options) => {
      const state = get()
      if (!state.scene || items.length === 0) return
      const next = new Map(items.map((item) => [item.id, item.transform]))
      let changed = false
      const nodes = state.scene.nodes.map((node) => {
        const transform = next.get(node.id)
        if (!transform) return node
        changed = true
        return { ...node, transform }
      })
      if (!changed) return
      commit(touch({ ...state.scene, nodes }), options)
    },

    setSnapStep: (kind, value) => {
      const state = get()
      if (!state.scene || !Number.isFinite(value) || value <= 0) return
      commit(
        touch({
          ...state.scene,
          editor: {
            ...state.scene.editor,
            snap: { ...state.scene.editor.snap, [kind]: value },
          },
        }),
        { record: false },
      )
    },

    setLocked: (id, locked, options) => get().setLockedMany([id], locked, options),

    setLockedMany: (ids, locked, options) => {
      const state = get()
      if (!state.scene) return

      const targets = new Set<string>()
      const queue = [...ids]
      while (queue.length > 0) {
        const id = queue.shift()!
        if (targets.has(id)) continue
        const root = getNode(state.scene, id)
        if (!root) continue
        targets.add(id)
        if (root.type === 'group') {
          for (const node of state.scene.nodes) {
            if (node.parentId === id) queue.push(node.id)
          }
        }
      }
      if (targets.size === 0) return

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

    setActiveCamera: (id, options) => {
      const state = get()
      if (!state.scene) return
      if (id) {
        const node = getNode(state.scene, id)
        if (!node || node.type !== 'camera') return
      }
      commit(
        touch({
          ...state.scene,
          editor: { ...state.scene.editor, activeCameraId: id },
        }),
        options,
      )
      set({ viewPinned: false })
    },

    setRendering: (rendering, options) => {
      const state = get()
      if (!state.scene) return
      commit(touch({ ...state.scene, rendering }), options)
    },

    setLookThrough: (id) => set({ lookThroughId: id, viewPinned: false }),

    setSweepDrawActive: (active) =>
      set(
        active ? { sweepDrawActive: true, editingSweepPoints: false } : { sweepDrawActive: false },
      ),

    setEditingSweepPoints: (editing) => set({ editingSweepPoints: editing }),

    requestView: (type) =>
      set((state) => ({
        viewCommand: { type, nonce: (state.viewCommand?.nonce ?? 0) + 1 },
        viewPinned: false,
      })),

    requestPose: (view) =>
      set((state) => ({
        poseCommand: { view, nonce: (state.poseCommand?.nonce ?? 0) + 1 },
        viewPinned: true,
      })),

    setParent: (id, parentId) => {
      const state = get()
      if (!state.scene) return
      const node = getNode(state.scene, id)
      if (!node) return

      commit(replaceNode(state.scene, id, (current) => ({ ...current, parentId })))
    },

    removeNode: (id) => get().removeNodes([id]),

    removeNodes: (ids) => {
      const state = get()
      if (!state.scene || ids.length === 0) return

      const removed = new Set<string>(ids)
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

      const nodes = state.scene.nodes.filter((node) => !removed.has(node.id))
      // 删除活动相机后自动回落到剩余第一台；没有相机时置空。
      let activeCameraId = state.scene.editor.activeCameraId
      if (activeCameraId && removed.has(activeCameraId)) {
        activeCameraId = nodes.find((node) => node.type === 'camera')?.id ?? null
      }
      const next = touch({
        ...state.scene,
        nodes,
        editor: { ...state.scene.editor, activeCameraId },
      })
      commit(next)

      const remaining = new Set([...state.selectedIds].filter((id) => !removed.has(id)))
      const primary = resolvePrimary(remaining, state.selectedId)
      set({
        selectedIds: remaining,
        selectedId: primary,
        selectionAnchorId:
          state.selectionAnchorId && remaining.has(state.selectionAnchorId)
            ? state.selectionAnchorId
            : primary,
      })
    },

    groupNodes: (ids, name) => {
      const state = get()
      if (!state.scene) return null
      const rootIds = topLevelSelectionIds(state.scene, ids)
      if (rootIds.length < 2) return null

      const groupId = createSceneId('n')
      const group: SceneNode = {
        id: groupId,
        type: 'group',
        name: name.trim() || 'Group',
        parentId: null,
        transform: createIdentityTransform(),
        visible: true,
        locked: false,
      }

      const roots = new Set(rootIds)
      const worldMatrices = buildWorldMatrices(state.scene)
      const nodes = state.scene.nodes.map((node) => {
        if (!roots.has(node.id)) return node
        const world = worldMatrices.get(node.id)
        return {
          ...node,
          parentId: groupId,
          transform: world ? decomposeWorldTransform(world) : node.transform,
        } as SceneNode
      })

      commit(touch({ ...state.scene, nodes: [...nodes, group] }))
      get().select(groupId)
      return groupId
    },

    ungroupNode: (id) => {
      const state = get()
      if (!state.scene) return null
      const group = getNode(state.scene, id)
      if (!group || group.type !== 'group' || group.locked) return null

      const children = state.scene.nodes.filter((node) => node.parentId === id)
      if (children.length === 0) return null

      const worldMatrices = buildWorldMatrices(state.scene)
      const groupWorld = worldMatrices.get(id)
      if (!groupWorld) return null
      const parentWorld = group.parentId ? worldMatrices.get(group.parentId) : null
      const inverseParent = parentWorld ? parentWorld.clone().invert() : new THREE.Matrix4()

      const childIds = new Set(children.map((child) => child.id))
      const nodes = state.scene.nodes
        .filter((node) => node.id !== id)
        .map((node) => {
          if (!childIds.has(node.id)) return node
          const local = composeTransformMatrix(node.transform)
          const world = new THREE.Matrix4().multiplyMatrices(groupWorld, local)
          const target = new THREE.Matrix4().multiplyMatrices(inverseParent, world)
          return {
            ...node,
            parentId: group.parentId,
            transform: decomposeWorldTransform(target),
          } as SceneNode
        })

      commit(touch({ ...state.scene, nodes }))
      get().selectMany(
        children.map((child) => child.id),
        children[0]?.id ?? null,
      )
      return children.map((child) => child.id)
    },

    insertNodes: (nodes, materials, selectIds) => {
      const state = get()
      if (!state.scene || nodes.length === 0) return
      commit(
        touch({
          ...state.scene,
          nodes: [...state.scene.nodes, ...nodes],
          materials: { ...state.scene.materials, ...materials },
        }),
      )
      if (selectIds && selectIds.length > 0) get().selectMany(selectIds, selectIds[0])
    },

    duplicateNode: (id) => {
      const state = get()
      if (!state.scene) return null

      const root = getNode(state.scene, id)
      if (!root) return null

      const usedNames = new Set(state.scene.nodes.map((item) => item.name))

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
          cloned.name = nextCopyName(node.name, usedNames)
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
      if (rootId) get().select(rootId)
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

    patchNodeMaterial: (nodeId, patch, options) =>
      get().patchNodesMaterial([nodeId], patch, options),

    patchNodesMaterial: (nodeIds, patch, options) =>
      get().updateNodeMaterials(nodeIds, () => patch, options),

    updateNodeMaterials: (nodeIds, update, options) => {
      const state = get()
      if (!state.scene) return
      const targets = new Set(nodeIds)
      if (targets.size === 0) return

      const scene = state.scene
      const materials = { ...scene.materials }
      let changed = false
      const nodes = scene.nodes.map((node) => {
        if (!targets.has(node.id) || node.type !== 'mesh' || !node.materialId) return node
        const existing = materials[node.materialId]
        if (!existing) return node

        const shared = scene.nodes.some(
          (item) =>
            item.id !== node.id && item.type === 'mesh' && item.materialId === node.materialId,
        )
        changed = true
        if (!shared) {
          materials[node.materialId] = { ...existing, ...update(existing) }
          return node
        }

        const clonedId = createSceneId('mat')
        materials[clonedId] = { ...existing, ...update(existing) }
        return { ...node, materialId: clonedId }
      })
      if (!changed) return

      commit(touch({ ...scene, nodes, materials }), options)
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
              past: [...state.past, snapshot(state, state.interactionStart)].slice(-HISTORY_LIMIT),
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

      const selectedIds = new Set(previous.selectedIds)
      set({
        scene: previous.scene,
        selectedIds,
        selectedId: previous.selectedId,
        selectionAnchorId: previous.selectedId,
        environmentSelected: previous.environmentSelected,
        past: state.past.slice(0, -1),
        future: [snapshot(state, state.scene), ...state.future],
        dirty: true,
        saveStatus: 'dirty',
        interactionStart: null,
      })
    },

    redo: () => {
      const state = get()
      const next = state.future[0]
      if (!next || !state.scene) return

      const selectedIds = new Set(next.selectedIds)
      set({
        scene: next.scene,
        selectedIds,
        selectedId: next.selectedId,
        selectionAnchorId: next.selectedId,
        environmentSelected: next.environmentSelected,
        past: [...state.past, snapshot(state, state.scene)].slice(-HISTORY_LIMIT),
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

/** 按场景顺序读取当前选中的节点；多选聚合与批量操作共用。 */
export function getSelectedNodes(
  scene: Scene | null,
  selectedIds: ReadonlySet<string>,
): SceneNode[] {
  if (!scene || selectedIds.size === 0) return []
  return scene.nodes.filter((node) => selectedIds.has(node.id))
}
