'use client'

import { create } from 'zustand'
import * as THREE from 'three'

import type { EditableGeometry } from '@snap3d/shared'
import {
  batchRename,
  canLinkSource,
  collectionNameConflict,
  createCollection,
  createDefaultExplodeConfig,
  createDefaultSceneAnimation,
  createIdentityTransform,
  createSceneId,
  getNode,
  getNodeMap,
  isLinkedGroup,
  materializeLinkedInstance,
  removeCollectionCascade,
  remapModifierOperands,
  snapAnimationTime,
  type AnimationProperty,
  type BatchRenameOptions,
  type CameraNodeConfig,
  type LightNodeConfig,
  type MeshSceneNodeV3,
  type Scene,
  type SceneAnimation,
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
  selectionBoxes,
  topLevelSelectionIds,
} from './align-distribute'
import type { EditorViewSnapshot } from './editor-view'

export type EditorTool = 'translate' | 'rotate' | 'scale'
export type EditorSpace = 'world' | 'local'
export type PivotMode = 'median' | 'individual' | 'cursor' | 'active'
export type TransformOrientation = 'world' | 'local' | 'normal' | 'view'
export type SaveStatus = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict' | 'local'
export type EditorViewCommand = 'top' | 'front' | 'right' | 'iso' | 'fit-all' | 'fit-selection'
export type SelectionFilterType = 'mesh' | 'group' | 'light' | 'camera'
export type MarqueeMode = 'box' | 'lasso'
export type SelectionMode = 'replace' | 'add' | 'subtract'

export interface SelectionFilter {
  types: Record<SelectionFilterType, boolean>
  skipLocked: boolean
  skipHidden: boolean
}

export interface SnapIndicatorState {
  point: [number, number, number]
  kind: string
}

export interface Measurement {
  id: string
  a: [number, number, number]
  b: [number, number, number]
}

export const DEFAULT_SELECTION_FILTER: SelectionFilter = {
  types: { mesh: true, group: true, light: true, camera: true },
  skipLocked: false,
  skipHidden: true,
}

const HISTORY_LIMIT = 100
/** M3：自定义网格让单条快照可能达到数百 KB，按估算内存再收紧一层。 */
const HISTORY_BYTES_LIMIT = 64 * 1024 * 1024
export const HISTORY_MEMORY_LIMIT = HISTORY_BYTES_LIMIT
const HISTORY_MIN_ENTRIES = 8

interface PatchOptions {
  record?: boolean
  /** 历史面板展示的步骤标签（WebMessageKey）。 */
  label?: string
}

interface HistorySnapshot {
  id: string
  at: number
  label: string
  scene: Scene
  selectedIds: string[]
  selectedId: string | null
  environmentSelected: boolean
  /** 估算内存占用（字节），用于历史内存上限。 */
  bytes: number
}

/** 估算快照内存：自定义几何按数组字节数计，其余按节点数近似。 */
export function estimateSceneBytes(scene: Scene): number {
  let bytes = 2048 + scene.nodes.length * 512
  for (const node of scene.nodes) {
    if (node.type !== 'mesh') continue
    const geometry = node.geometry as unknown as {
      kind?: string
      positions?: number[]
      indices?: number[]
      uvs?: number[]
      normals?: number[]
    }
    if (geometry?.kind !== 'custom') continue
    bytes +=
      ((geometry.positions?.length ?? 0) +
        (geometry.indices?.length ?? 0) +
        (geometry.uvs?.length ?? 0) +
        (geometry.normals?.length ?? 0)) *
      8
  }
  return bytes
}

/** 先按步数截断，再按估算内存丢弃最旧步骤（至少保留若干步以便撤销）。 */
export function capHistory(entries: HistorySnapshot[]): HistorySnapshot[] {
  const kept = entries.slice(-HISTORY_LIMIT)
  let total = kept.reduce((sum, entry) => sum + entry.bytes, 0)
  let start = 0
  while (total > HISTORY_BYTES_LIMIT && kept.length - start > HISTORY_MIN_ENTRIES) {
    total -= kept[start]!.bytes
    start += 1
  }
  return start === 0 ? kept : kept.slice(start)
}

let historyCounter = 0

function nextHistoryId(): string {
  historyCounter += 1
  return `h_${Date.now().toString(36)}_${historyCounter.toString(36)}`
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
  /** M3-7：对象模式枢轴策略；不写入场景。 */
  pivotMode: PivotMode
  /** M3-7：世界/局部/法线/视图坐标系。 */
  orientation: TransformOrientation
  /** M3-7：3D 光标（世界坐标），仅编辑器瞬态。 */
  cursor: [number, number, number]
  proportional: boolean
  proportionalRadius: number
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
  /** X-Ray：框选/点选忽略遮挡，允许选中被挡住的对象。 */
  xray: boolean
  /** 孤立：只渲染并选中这些节点及其后代；null 表示未孤立。 */
  isolatedIds: ReadonlySet<string> | null
  /** 屏幕空间框选/套索的过滤条件。 */
  selectionFilter: SelectionFilter
  marqueeMode: MarqueeMode | null
  marqueeOverlay: {
    mode: MarqueeMode
    points: Array<{ x: number; y: number }>
    additive: boolean
    subtractive: boolean
  } | null
  /** 模态变换当前命中的吸附点，仅用于画布指示器。 */
  snapIndicator: SnapIndicatorState | null
  measureMode: boolean
  /**
   * 变换手柄是否正在拖动。three-stdlib 的 TransformControls 不会派发
   * dragging-changed，drei 因此无法自动暂停 OrbitControls，需要自己标记。
   */
  gizmoDragging: boolean
  measurements: Measurement[]
  /** M5-2：底部时间轴是否展开；属于编辑器偏好吗？否，跟随项目会话即可。 */
  timelineOpen: boolean
  /** M5-2：播放状态是瞬态，不进历史、不写入 Scene。 */
  animationPlaying: boolean
  animationTime: number
  /** M5-2：播放头/关键帧吸附到 1/30 秒。 */
  animationSnap: boolean
  past: HistorySnapshot[]
  future: HistorySnapshot[]
  interactionStart: Scene | null
  interactionLabel: string

  init: (scene: Scene, selectedId?: string | null) => void
  select: (id: string | null) => void
  toggleSelected: (id: string) => void
  selectRange: (ids: readonly string[], primary?: string | null) => void
  selectMany: (ids: readonly string[], primary?: string | null) => void
  /** 框选/全选/反选共用：replace 覆盖、add 追加、subtract 减去。 */
  selectSet: (ids: readonly string[], mode: SelectionMode, primary?: string | null) => void
  clearSelection: () => void
  selectEnvironment: () => void
  setTool: (tool: EditorTool) => void
  setSpace: (space: EditorSpace) => void
  setPivotMode: (mode: PivotMode) => void
  setOrientation: (orientation: TransformOrientation) => void
  setCursor: (cursor: [number, number, number]) => void
  resetCursor: () => void
  setProportional: (enabled: boolean, radius?: number) => void
  toggleSnap: () => void
  toggleGrid: () => void
  toggleXray: () => void
  setIsolation: (ids: Iterable<string> | null) => void
  toggleIsolation: (ids: readonly string[]) => void
  setSelectionFilter: (
    patch: Partial<Omit<SelectionFilter, 'types'>> & {
      types?: Partial<SelectionFilter['types']>
    },
  ) => void
  setMarqueeMode: (mode: MarqueeMode | null) => void
  setMarqueeOverlay: (overlay: EditorState['marqueeOverlay']) => void
  setSnapIndicator: (indicator: SnapIndicatorState | null) => void
  setMeasureMode: (active: boolean) => void
  setGizmoDragging: (active: boolean) => void
  addMeasurement: (a: [number, number, number], b: [number, number, number]) => void
  clearMeasurements: () => void
  setSaveStatus: (status: SaveStatus) => void
  setFrameRate: (fps: number) => void
  markSaved: (scene?: Scene) => void

  applyScene: (next: Scene, options?: PatchOptions) => void
  addNodes: (
    nodes: SceneNode[],
    options?: { select?: string; record?: boolean; label?: string },
  ) => void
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
  /** 隐藏/显示选中节点；分组会同步到全部后代。 */
  setVisibleMany: (ids: readonly string[], visible: boolean, options?: PatchOptions) => void
  /** Alt+H：显示全部节点。 */
  showAllNodes: () => void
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
  /**
   * 把选中节点收进一个新组，保留各自世界位置；成功返回组 id。
   * `origin: 'center'` 把组原点放到选区包围盒中心；`explode` 同时启用拆解。
   */
  groupNodes: (
    ids: readonly string[],
    name: string,
    options?: { origin?: 'world' | 'center'; explode?: boolean },
  ) => string | null
  /** 解组：按世界矩阵把子节点重新挂到组的父级，返回子节点 id。 */
  ungroupNode: (id: string) => string[] | null
  /** 粘贴/导入用：一次写入节点与材质并切换选中，只提交一条历史。 */
  insertNodes: (
    nodes: readonly SceneNode[],
    materials: Readonly<Record<string, SceneMaterial>>,
    selectIds?: readonly string[],
  ) => void
  duplicateNode: (id: string) => string | null
  /** 从普通 group 创建链接实例（只保存实例自身变换，源组件更新自动同步）。 */
  createLinkedInstance: (sourceId: string) => string | null
  /** 把链接实例独立化为普通子树（保留实例根 id/变换，源与其它实例不受影响）。 */
  unlinkInstance: (instanceId: string) => string | null
  moveNode: (id: string, direction: -1 | 1) => void

  /** M4-4：集合（组织/显隐/锁定），全部可撤销。返回新集合 id。 */
  addCollection: (name?: string, parentId?: string | null) => string | null
  renameCollection: (id: string, name: string) => boolean
  setCollectionVisible: (id: string, visible: boolean) => void
  setCollectionLocked: (id: string, locked: boolean) => void
  removeCollection: (id: string) => void
  assignNodesToCollection: (ids: readonly string[], collectionId: string | null) => void
  /** M4-4：批量改名（前缀/后缀/序号），单条历史。 */
  batchRenameNodes: (ids: readonly string[], options: BatchRenameOptions) => void

  /** M5-2：时间轴开关与播放控制（瞬态，不进历史）。 */
  toggleTimeline: () => void
  setAnimationPlaying: (playing: boolean) => void
  setAnimationTime: (time: number) => void
  toggleAnimationSnap: () => void
  /** M5-2：动画数据本身的编辑都进历史，可撤销。 */
  setSceneAnimation: (animation: SceneAnimation | undefined, options?: PatchOptions) => void
  setAnimationDuration: (duration: number) => void
  toggleAnimationLoop: () => void
  addKeyframe: (
    nodeId: string,
    property: AnimationProperty,
    time: number,
    value: readonly number[],
    options?: PatchOptions,
  ) => void
  removeKeyframe: (trackIndex: number, keyframeIndex: number) => void
  /** 拖动关键帧：时间被夹在相邻关键帧之间，保证严格递增。 */
  moveKeyframe: (
    trackIndex: number,
    keyframeIndex: number,
    time: number,
    options?: PatchOptions,
  ) => void
  addCameraCut: (time: number, cameraId: string) => void
  removeCameraCut: (index: number) => void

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

  beginInteraction: (label?: string) => void
  endInteraction: () => void
  /** 模态变换取消：恢复到事务开始前的场景，不写历史。 */
  cancelInteraction: () => void
  undo: () => void
  redo: () => void
  /** 历史面板跳转：恢复到第 index 条历史之前的状态，保留后续用于重做。 */
  jumpToHistory: (index: number) => void
}

/**
 * 撤销/重做/跳转只恢复场景内容，工具、坐标系与网格开关属于编辑器偏好，
 * 不参与历史（M1-8），因此始终沿用当前值。
 */
function withEditorUi(restored: Scene, current: Scene): Scene {
  return {
    ...restored,
    editor: {
      ...restored.editor,
      activeTool: current.editor.activeTool,
      space: current.editor.space,
      grid: current.editor.grid,
    },
  }
}

function touch(scene: Scene): Scene {
  return {
    ...scene,
    meta: { ...scene.meta, updatedAt: new Date().toISOString() },
  }
}

function snapshot(state: EditorState, scene: Scene, label: string): HistorySnapshot {
  return {
    id: nextHistoryId(),
    at: Date.now(),
    label,
    scene,
    selectedIds: [...state.selectedIds],
    selectedId: state.selectedId,
    environmentSelected: state.environmentSelected,
    bytes: estimateSceneBytes(scene),
  }
}

function pushHistory(
  state: EditorState,
  scene: Scene,
  label: string,
): Pick<EditorState, 'past' | 'future'> {
  return {
    past: capHistory([...state.past, snapshot(state, scene, label)]),
    future: [],
  }
}

function replaceNode(scene: Scene, id: string, transform: (node: SceneNode) => SceneNode): Scene {
  return touch({
    ...scene,
    nodes: scene.nodes.map((node) => (node.id === id ? transform(node) : node)),
  })
}

/** 删除节点时同步清理动画轨道与相机切换里的悬空引用。 */
function pruneAnimationReferences(scene: Scene, removed: ReadonlySet<string>): Scene {
  const animation = scene.animation
  if (!animation) return scene

  const tracks = animation.tracks.filter((track) => !removed.has(track.nodeId))
  const cameraCuts = animation.cameraCuts?.filter((cut) => !removed.has(cut.cameraId))
  if (
    tracks.length === animation.tracks.length &&
    (cameraCuts?.length ?? 0) === (animation.cameraCuts?.length ?? 0)
  ) {
    return scene
  }

  const nextAnimation = { ...animation, tracks }
  if (cameraCuts && cameraCuts.length > 0) {
    nextAnimation.cameraCuts = cameraCuts
  } else {
    delete nextAnimation.cameraCuts
  }
  return { ...scene, animation: nextAnimation }
}

/** 删除节点时清理布尔/裁剪修改器里指向已删除节点的操作数引用。 */
function pruneModifierReferences(scene: Scene, removed: ReadonlySet<string>): Scene {
  let changed = false
  const nodes = scene.nodes.map((node) => {
    if (node.type !== 'mesh') return node
    const modifiers = (node as unknown as MeshSceneNodeV3).modifiers
    if (!modifiers || modifiers.length === 0) return node
    const nextModifiers = modifiers.filter(
      (modifier) =>
        (modifier.type !== 'boolean' && modifier.type !== 'clip') ||
        !removed.has(modifier.operandNodeId),
    )
    if (nextModifiers.length === modifiers.length) return node
    changed = true
    if (nextModifiers.length === 0) {
      const copy = { ...node }
      delete (copy as { modifiers?: unknown }).modifiers
      return copy
    }
    return { ...node, modifiers: nextModifiers } as unknown as SceneNode
  })
  return changed ? { ...scene, nodes } : scene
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
      ...(record
        ? pushHistory(state, state.scene ?? next, options?.label ?? 'editorTransform')
        : {}),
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
    pivotMode: 'median',
    orientation: 'world',
    cursor: [0, 0, 0],
    proportional: false,
    proportionalRadius: 0.25,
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
    xray: false,
    isolatedIds: null,
    selectionFilter: {
      types: { ...DEFAULT_SELECTION_FILTER.types },
      skipLocked: DEFAULT_SELECTION_FILTER.skipLocked,
      skipHidden: DEFAULT_SELECTION_FILTER.skipHidden,
    },
    marqueeMode: null,
    marqueeOverlay: null,
    snapIndicator: null,
    measureMode: false,
    gizmoDragging: false,
    measurements: [],
    timelineOpen: false,
    animationPlaying: false,
    animationTime: 0,
    animationSnap: true,
    past: [],
    future: [],
    interactionStart: null,
    interactionLabel: 'editorTransform',

    init: (scene, selectedId = null) => {
      const nextSelectedId = selectedId && getNode(scene, selectedId) ? selectedId : null
      const editor = scene.editor
      set({
        scene,
        selectedIds: nextSelectedId ? new Set([nextSelectedId]) : new Set(),
        selectedId: nextSelectedId,
        selectionAnchorId: nextSelectedId,
        environmentSelected: false,
        tool: editor.activeTool,
        space: editor.space,
        gridVisible: editor.grid,
        dirty: false,
        saveStatus: 'saved',
        lookThroughId: null,
        sweepDrawActive: false,
        editingSweepPoints: false,
        viewCommand: null,
        poseCommand: null,
        viewPinned: false,
        isolatedIds: null,
        marqueeMode: null,
        marqueeOverlay: null,
        snapIndicator: null,
        measureMode: false,
        measurements: [],
        timelineOpen: false,
        animationPlaying: false,
        animationTime: 0,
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

    selectSet: (ids, mode, primary) => {
      const state = get()
      if (mode === 'replace') {
        set(selectionState(ids, primary))
        return
      }
      const next = new Set(state.selectedIds)
      if (mode === 'add') for (const id of ids) next.add(id)
      else for (const id of ids) next.delete(id)
      set(selectionState(next, primary ?? state.selectedId, state.selectionAnchorId))
    },

    clearSelection: () => get().select(null),

    selectEnvironment: () =>
      set({
        selectedIds: new Set<string>(),
        selectedId: null,
        selectionAnchorId: null,
        environmentSelected: true,
      }),
    setTool: (tool) => {
      const state = get()
      set({ tool })
      if (state.scene)
        commit(
          { ...state.scene, editor: { ...state.scene.editor, activeTool: tool } },
          { record: false },
        )
    },
    setSpace: (space) => {
      const state = get()
      set({ space })
      if (state.scene)
        commit({ ...state.scene, editor: { ...state.scene.editor, space } }, { record: false })
    },
    setPivotMode: (pivotMode) => set({ pivotMode }),
    setOrientation: (orientation) => set({ orientation }),
    setCursor: (cursor) => set({ cursor: [...cursor] as [number, number, number] }),
    resetCursor: () => set({ cursor: [0, 0, 0] }),
    setProportional: (proportional, radius) =>
      set((state) => ({
        proportional,
        proportionalRadius:
          radius === undefined ? state.proportionalRadius : Math.max(0.001, radius),
      })),
    toggleSnap: () => set((state) => ({ snapEnabled: !state.snapEnabled })),
    toggleGrid: () => {
      const state = get()
      const grid = !state.gridVisible
      set({ gridVisible: grid })
      if (state.scene)
        commit({ ...state.scene, editor: { ...state.scene.editor, grid } }, { record: false })
    },
    toggleXray: () => set((state) => ({ xray: !state.xray })),
    setIsolation: (ids) => set({ isolatedIds: ids ? new Set(ids) : null }),
    toggleIsolation: (ids) => {
      const state = get()
      const active = state.isolatedIds !== null
      set({ isolatedIds: active ? null : new Set(ids) })
    },
    setSelectionFilter: (patch) =>
      set((state) => ({
        selectionFilter: {
          ...state.selectionFilter,
          ...patch,
          types: { ...state.selectionFilter.types, ...patch.types },
        },
      })),
    setMarqueeMode: (mode) => set({ marqueeMode: mode, marqueeOverlay: null }),
    setMarqueeOverlay: (overlay) => set({ marqueeOverlay: overlay }),
    setSnapIndicator: (snapIndicator) => set({ snapIndicator }),
    setMeasureMode: (active) => set(active ? { measureMode: true } : { measureMode: false }),
    setGizmoDragging: (active) => set({ gizmoDragging: active }),
    addMeasurement: (a, b) =>
      set((state) => ({
        measurements: [...state.measurements, { id: nextHistoryId(), a, b } satisfies Measurement],
      })),
    clearMeasurements: () => set({ measurements: [] }),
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
      commit(next, { record: options.record ?? true, label: options.label ?? 'historyAdd' })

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

    setTransform: (id, transform, options) => {
      const state = get()
      const node = state.scene ? getNode(state.scene, id) : null
      if (!node || node.locked) return
      get().patchNode(id, { transform }, { label: 'editorTransform', ...options })
    },

    setTransforms: (items, options) => {
      const state = get()
      if (!state.scene || items.length === 0) return
      // 锁定对象不参与任何变换（含多选 gizmo 与模态变换）。
      const locked = new Set(state.scene.nodes.filter((node) => node.locked).map((node) => node.id))
      const next = new Map(
        items.filter((item) => !locked.has(item.id)).map((item) => [item.id, item.transform]),
      )
      if (next.size === 0) return
      let changed = false
      const nodes = state.scene.nodes.map((node) => {
        const transform = next.get(node.id)
        if (!transform) return node
        changed = true
        return { ...node, transform }
      })
      if (!changed) return
      commit(touch({ ...state.scene, nodes }), { label: 'editorTransform', ...options })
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
      commit(next, { label: 'editorNodeLocked', ...options })
    },

    setVisibleMany: (ids, visible, options) => {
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
        nodes: state.scene.nodes.map((node) =>
          targets.has(node.id) ? { ...node, visible } : node,
        ),
      })
      commit(next, { label: 'editorVisibility', ...options })
    },

    showAllNodes: () => {
      const state = get()
      if (!state.scene) return
      const hidden = state.scene.nodes.filter((node) => !node.visible)
      if (hidden.length === 0) return
      const next = touch({
        ...state.scene,
        nodes: state.scene.nodes.map((node) => (node.visible ? node : { ...node, visible: true })),
      })
      commit(next, { label: 'editorVisibility' })
    },

    setGeometry: (id, geometry, options) => {
      const node = get().scene ? getNode(get().scene!, id) : null
      if (!node || node.locked) return
      get().patchNode(id, { geometry }, { label: 'editorGeometry', ...options })
    },

    setMaterialRef: (id, materialId, options) => {
      const node = get().scene ? getNode(get().scene!, id) : null
      if (!node || node.locked) return
      get().patchNode(id, { materialId }, { label: 'editorMaterial', ...options })
    },

    setLight: (id, patch, options) => {
      const node = get().scene ? getNode(get().scene!, id) : null
      if (!node || node.type !== 'light') return
      get().patchNode(
        id,
        { light: { ...node.light, ...patch } },
        { label: 'editorLight', ...options },
      )
    },

    setCamera: (id, patch, options) => {
      const node = get().scene ? getNode(get().scene!, id) : null
      if (!node || node.type !== 'camera') return
      get().patchNode(
        id,
        { camera: { ...node.camera, ...patch } },
        { label: 'editorCamera', ...options },
      )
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
        { label: 'editorCamera', ...options },
      )
      set({ viewPinned: false })
    },

    setRendering: (rendering, options) => {
      const state = get()
      if (!state.scene) return
      commit(touch({ ...state.scene, rendering }), { label: 'editorTransform', ...options })
    },

    toggleTimeline: () =>
      set((state) => ({
        timelineOpen: !state.timelineOpen,
        animationPlaying: state.timelineOpen ? false : state.animationPlaying,
      })),

    setAnimationPlaying: (playing) => set({ animationPlaying: playing }),

    setAnimationTime: (time) => set({ animationTime: Math.max(0, time) }),

    toggleAnimationSnap: () => set((state) => ({ animationSnap: !state.animationSnap })),

    setSceneAnimation: (animation, options) => {
      const state = get()
      if (!state.scene) return
      commit(touch({ ...state.scene, animation }), { label: 'editorAnimation', ...options })
    },

    setAnimationDuration: (duration) => {
      const state = get()
      if (!state.scene) return
      const animation = state.scene.animation
      if (!animation) return
      const nextDuration = Math.min(600, Math.max(0.1, duration))
      // 缩短时长时截断超出的关键帧与相机切换，避免保存时被 Schema 拒绝。
      const tracks = animation.tracks
        .map((track) => ({
          ...track,
          keyframes: track.keyframes.filter((keyframe) => keyframe.time <= nextDuration),
        }))
        .filter((track) => track.keyframes.length > 0)
      const cameraCuts = animation.cameraCuts?.filter((cut) => cut.time <= nextDuration)
      commit(
        touch({
          ...state.scene,
          animation: {
            ...animation,
            duration: nextDuration,
            tracks,
            ...(cameraCuts && cameraCuts.length > 0 ? { cameraCuts } : { cameraCuts: undefined }),
          },
        }),
        { label: 'editorAnimationDuration' },
      )
      set({ animationTime: Math.min(get().animationTime, nextDuration) })
    },

    toggleAnimationLoop: () => {
      const state = get()
      if (!state.scene?.animation) return
      commit(
        touch({
          ...state.scene,
          animation: { ...state.scene.animation, loop: !state.scene.animation.loop },
        }),
        { label: 'editorAnimationLoop' },
      )
    },

    addKeyframe: (nodeId, property, time, value, options) => {
      const state = get()
      if (!state.scene) return
      const animation = state.scene.animation ?? createDefaultSceneAnimation()
      const clamped = Math.min(animation.duration, Math.max(0, snapAnimationTime(time, true)))
      const tracks = animation.tracks.map((track) => ({
        ...track,
        keyframes: [...track.keyframes],
      }))
      const index = tracks.findIndex(
        (track) => track.nodeId === nodeId && track.property === property,
      )
      const values = [...value]
      if (index < 0) {
        if (tracks.length >= 200) return
        tracks.push({ nodeId, property, keyframes: [{ time: clamped, value: values }] })
      } else {
        const track = tracks[index]!
        const keyframes = track.keyframes.filter(
          (keyframe) => Math.abs(keyframe.time - clamped) > 1e-6,
        )
        keyframes.push({ time: clamped, value: values })
        keyframes.sort((a, b) => a.time - b.time)
        tracks[index] = { ...track, keyframes }
      }
      commit(touch({ ...state.scene, animation: { ...animation, tracks } }), {
        label: 'editorAnimationKeyframeAdded',
        ...options,
      })
    },

    removeKeyframe: (trackIndex, keyframeIndex) => {
      const state = get()
      const animation = state.scene?.animation
      if (!state.scene || !animation) return
      const track = animation.tracks[trackIndex]
      if (!track || !track.keyframes[keyframeIndex]) return
      const keyframes = track.keyframes.filter((_, index) => index !== keyframeIndex)
      const tracks =
        keyframes.length === 0
          ? animation.tracks.filter((_, index) => index !== trackIndex)
          : animation.tracks.map((item, index) =>
              index === trackIndex ? { ...item, keyframes } : item,
            )
      commit(touch({ ...state.scene, animation: { ...animation, tracks } }), {
        label: 'editorAnimationKeyframeRemoved',
      })
    },

    moveKeyframe: (trackIndex, keyframeIndex, time, options) => {
      const state = get()
      const animation = state.scene?.animation
      if (!state.scene || !animation) return
      const track = animation.tracks[trackIndex]
      const current = track?.keyframes[keyframeIndex]
      if (!track || !current) return
      const previous = track.keyframes[keyframeIndex - 1]
      const next = track.keyframes[keyframeIndex + 1]
      const min = previous ? previous.time + 0.001 : 0
      const max = Math.max(
        min,
        Math.min(next ? next.time - 0.001 : animation.duration, animation.duration),
      )
      const target = Math.min(max, Math.max(min, snapAnimationTime(time, state.animationSnap)))
      if (Math.abs(target - current.time) < 1e-6) return
      const keyframes = track.keyframes.map((keyframe, index) =>
        index === keyframeIndex ? { ...keyframe, time: target } : keyframe,
      )
      const tracks = animation.tracks.map((item, index) =>
        index === trackIndex ? { ...item, keyframes } : item,
      )
      commit(touch({ ...state.scene, animation: { ...animation, tracks } }), {
        label: 'editorAnimationKeyframeMoved',
        ...options,
      })
    },

    addCameraCut: (time, cameraId) => {
      const state = get()
      if (!state.scene) return
      const node = getNode(state.scene, cameraId)
      if (!node || node.type !== 'camera') return
      const animation = state.scene.animation ?? createDefaultSceneAnimation()
      const clamped = Math.min(animation.duration, Math.max(0, snapAnimationTime(time, true)))
      const cuts = (animation.cameraCuts ?? []).filter((cut) => Math.abs(cut.time - clamped) > 1e-6)
      cuts.push({ time: clamped, cameraId })
      cuts.sort((a, b) => a.time - b.time)
      if (cuts.length > 100) return
      commit(touch({ ...state.scene, animation: { ...animation, cameraCuts: cuts } }), {
        label: 'editorAnimationCameraCutAdded',
      })
    },

    removeCameraCut: (index) => {
      const state = get()
      const animation = state.scene?.animation
      if (!state.scene || !animation?.cameraCuts?.[index]) return
      const cameraCuts = animation.cameraCuts.filter((_, itemIndex) => itemIndex !== index)
      commit(
        touch({
          ...state.scene,
          animation: {
            ...animation,
            ...(cameraCuts.length > 0 ? { cameraCuts } : { cameraCuts: undefined }),
          },
        }),
        { label: 'editorAnimationCameraCutRemoved' },
      )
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
      if (!node || node.locked) return
      if (parentId !== null) {
        const parent = getNode(state.scene, parentId)
        // 链接实例没有规范子节点；同时源组件不得成为其链接实例的后代。
        if (!parent || parent.type !== 'group' || isLinkedGroup(parent)) return
        let cursor: SceneNode | null = parent
        let guard = 0
        while (cursor && guard < 256) {
          if (isLinkedGroup(cursor) && cursor.linkedSourceId === id) return
          cursor = cursor.parentId ? getNode(state.scene, cursor.parentId) : null
          guard += 1
        }
      }

      commit(
        replaceNode(state.scene, id, (current) => ({ ...current, parentId })),
        {
          label: 'editorTransform',
        },
      )
    },

    removeNode: (id) => get().removeNodes([id]),

    removeNodes: (ids) => {
      const state = get()
      if (!state.scene || ids.length === 0) return

      // 锁定对象不可删除；先过滤再展开后代，避免批量删除绕过锁定。
      const requested = ids.filter((id) => {
        const node = state.scene ? getNode(state.scene, id) : null
        return node !== null && !node.locked
      })
      if (requested.length === 0) return

      const removed = new Set<string>(requested)
      let changed = true
      while (changed) {
        changed = false
        for (const node of state.scene.nodes) {
          if (removed.has(node.id)) continue
          // 规范后代级联 + 删除源组件时级联删除引用它的链接实例。
          if (
            (node.parentId && removed.has(node.parentId)) ||
            (isLinkedGroup(node) && removed.has(node.linkedSourceId))
          ) {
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
      const prunedScene = pruneModifierReferences(
        { ...pruneAnimationReferences(state.scene, removed), nodes },
        removed,
      )
      const next = touch({
        ...prunedScene,
        editor: { ...state.scene.editor, activeCameraId },
      })
      commit(next, { label: 'editorDeleteNode' })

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

    groupNodes: (ids, name, options) => {
      const state = get()
      if (!state.scene) return null
      const rootIds = topLevelSelectionIds(state.scene, ids)
      if (rootIds.length < 2) return null

      const origin = options?.origin ?? 'world'
      const transform = createIdentityTransform()
      if (origin === 'center') {
        const boxes = selectionBoxes(state.scene, rootIds)
        if (boxes.length > 0) {
          const min = [Infinity, Infinity, Infinity]
          const max = [-Infinity, -Infinity, -Infinity]
          for (const box of boxes) {
            for (let axis = 0; axis < 3; axis += 1) {
              min[axis] = Math.min(min[axis]!, box.min[axis]!)
              max[axis] = Math.max(max[axis]!, box.max[axis]!)
            }
          }
          transform.position = [0, 1, 2].map((axis) => {
            const value = (min[axis]! + max[axis]!) / 2
            return Math.round(value * 1e6) / 1e6
          }) as [number, number, number]
        }
      }

      const groupId = createSceneId('n')
      const group = {
        id: groupId,
        type: 'group',
        name: name.trim() || 'Group',
        parentId: null,
        transform,
        visible: true,
        locked: false,
        ...(options?.explode ? { explode: createDefaultExplodeConfig() } : {}),
      } as SceneNode

      const roots = new Set(rootIds)
      const worldMatrices = buildWorldMatrices(state.scene)
      const groupWorld = composeTransformMatrix(group.transform)
      const inverseGroupWorld = groupWorld.clone().invert()
      const nodes = state.scene.nodes.map((node) => {
        if (!roots.has(node.id)) return node
        const world = worldMatrices.get(node.id)
        return {
          ...node,
          parentId: groupId,
          transform: world
            ? decomposeWorldTransform(inverseGroupWorld.clone().multiply(world))
            : node.transform,
        } as SceneNode
      })

      commit(touch({ ...state.scene, nodes: [...nodes, group] }), {
        label: 'editorGroupSelection',
      })
      get().select(groupId)
      return groupId
    },

    ungroupNode: (id) => {
      const state = get()
      if (!state.scene) return null
      const group = getNode(state.scene, id)
      if (!group || group.type !== 'group' || group.locked) return null
      // 链接实例用「独立化」代替普通解组；被引用的源组件禁止解组。
      if (isLinkedGroup(group)) return null
      if (state.scene.nodes.some((node) => isLinkedGroup(node) && node.linkedSourceId === id)) {
        return null
      }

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

      commit(touch(pruneAnimationReferences({ ...state.scene, nodes }, new Set([id]))), {
        label: 'editorUngroupSelection',
      })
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
        { label: 'historyPaste' },
      )
      if (selectIds && selectIds.length > 0) get().selectMany(selectIds, selectIds[0])
    },

    duplicateNode: (id) => {
      const state = get()
      if (!state.scene) return null

      const root = getNode(state.scene, id)
      if (!root || root.locked) return null

      // 复制件的编号只在同一父级分组内递增，避免被其他分组里的同名节点顶到更大的序号。
      const usedNames = new Set(
        state.scene.nodes
          .filter((item) => item.parentId === root.parentId)
          .map((item) => item.name),
      )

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
      // 克隆子树内的布尔/裁剪操作数改指向克隆体；子树外的操作数继续引用原节点。
      for (let index = 0; index < subtree.length; index += 1) {
        const node = subtree[index]!
        const remapped = remapModifierOperands(node, map)
        if (remapped !== node) subtree[index] = remapped
      }

      commit(
        touch({
          ...state.scene,
          materials: { ...state.scene.materials, ...clonedMaterials },
          nodes: [...state.scene.nodes, ...subtree],
        }),
        { label: 'editorDuplicateNode' },
      )
      const rootId = map.get(id) ?? null
      if (rootId) get().select(rootId)
      return rootId
    },

    createLinkedInstance: (sourceId) => {
      const state = get()
      if (!state.scene) return null
      const source = getNode(state.scene, sourceId)
      if (!source || source.locked || !canLinkSource(state.scene, sourceId)) return null

      const usedNames = new Set(
        state.scene.nodes
          .filter((item) => item.parentId === source.parentId)
          .map((item) => item.name),
      )
      const instanceId = createSceneId('n')
      const instance = {
        id: instanceId,
        type: 'group',
        name: nextCopyName(source.name, usedNames),
        parentId: source.parentId,
        transform: {
          ...createIdentityTransform(),
          position: [
            source.transform.position[0] + 0.1,
            source.transform.position[1],
            source.transform.position[2] + 0.1,
          ],
        },
        visible: true,
        locked: false,
        linkedSourceId: sourceId,
        collectionId: source.collectionId,
      } as SceneNode

      commit(touch({ ...state.scene, nodes: [...state.scene.nodes, instance] }), {
        label: 'editorLinkInstance',
      })
      get().select(instanceId)
      return instanceId
    },

    unlinkInstance: (instanceId) => {
      const state = get()
      if (!state.scene) return null
      const instance = getNode(state.scene, instanceId)
      if (!instance || instance.locked || !isLinkedGroup(instance)) return null
      const next = materializeLinkedInstance(state.scene, instanceId)
      if (next === state.scene) return null
      commit(touch(next), { label: 'editorUnlinkInstance' })
      get().select(instanceId)
      return instanceId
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

      commit(touch({ ...state.scene, nodes }), { label: 'historyReorder' })
    },

    addCollection: (name, parentId = null) => {
      const state = get()
      if (!state.scene) return null
      const collections = state.scene.collections ?? []
      if (collections.length >= 100) return null
      const fallbackName = name?.trim() || 'Collection'
      let candidate = fallbackName.slice(0, 120)
      let suffix = 2
      while (collectionNameConflict(collections, candidate, parentId)) {
        candidate = `${fallbackName.slice(0, 110)} ${suffix}`
        suffix += 1
      }
      const collection = createCollection(candidate, parentId)
      commit(touch({ ...state.scene, collections: [...collections, collection] }), {
        label: 'historyCollection',
      })
      return collection.id
    },

    renameCollection: (id, name) => {
      const state = get()
      if (!state.scene) return false
      const collections = state.scene.collections ?? []
      const target = collections.find((collection) => collection.id === id)
      const trimmed = name.trim().slice(0, 120)
      if (!target || !trimmed) return false
      if (collectionNameConflict(collections, trimmed, target.parentId, id)) return false
      commit(
        touch({
          ...state.scene,
          collections: collections.map((collection) =>
            collection.id === id ? { ...collection, name: trimmed } : collection,
          ),
        }),
        { label: 'historyCollection' },
      )
      return true
    },

    setCollectionVisible: (id, visible) => {
      const state = get()
      if (!state.scene?.collections) return
      commit(
        touch({
          ...state.scene,
          collections: state.scene.collections.map((collection) =>
            collection.id === id ? { ...collection, visible } : collection,
          ),
        }),
        { label: 'historyCollection' },
      )
    },

    setCollectionLocked: (id, locked) => {
      const state = get()
      if (!state.scene?.collections) return
      commit(
        touch({
          ...state.scene,
          collections: state.scene.collections.map((collection) =>
            collection.id === id ? { ...collection, locked } : collection,
          ),
        }),
        { label: 'historyCollection' },
      )
    },

    removeCollection: (id) => {
      const state = get()
      if (!state.scene?.collections) return
      const next = removeCollectionCascade(state.scene, id)
      commit(touch({ ...state.scene, ...next }), { label: 'historyCollection' })
    },

    assignNodesToCollection: (ids, collectionId) => {
      const state = get()
      if (!state.scene) return
      const set = new Set(ids)
      if (set.size === 0) return
      commit(
        touch({
          ...state.scene,
          nodes: state.scene.nodes.map((node) =>
            set.has(node.id)
              ? {
                  ...node,
                  ...(collectionId === null ? { collectionId: null } : { collectionId }),
                }
              : node,
          ),
        }),
        { label: 'historyCollection' },
      )
    },

    batchRenameNodes: (ids, options) => {
      const state = get()
      if (!state.scene) return
      const set = new Set(ids)
      const targets = state.scene.nodes.filter((node) => set.has(node.id))
      if (targets.length === 0) return
      const renamed = new Map(batchRename(targets, options).map((item) => [item.id, item.name]))
      commit(
        touch({
          ...state.scene,
          nodes: state.scene.nodes.map((node) =>
            renamed.has(node.id) ? { ...node, name: renamed.get(node.id)! } : node,
          ),
        }),
        { label: 'historyBatchRename' },
      )
    },

    upsertMaterial: (id, material, options) => {
      const state = get()
      if (!state.scene) return
      commit(touch({ ...state.scene, materials: { ...state.scene.materials, [id]: material } }), {
        label: 'editorMaterial',
        ...options,
      })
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
        { label: 'editorMaterial', ...options },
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
      commit(touch({ ...state.scene, materials, nodes }), { label: 'editorMaterial' })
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
        if (node.locked) return node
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
      commit(touch({ ...state.scene, environment }), { label: 'editorEnvironment', ...options })
    },

    beginInteraction: (label) => {
      const state = get()
      if (!state.scene || state.interactionStart) return
      set({ interactionStart: state.scene, interactionLabel: label ?? 'editorTransform' })
    },

    endInteraction: () => {
      const state = get()
      if (!state.interactionStart || !state.scene) return

      const changed = state.interactionStart !== state.scene
      set({
        interactionStart: null,
        ...(changed
          ? {
              past: capHistory([
                ...state.past,
                snapshot(state, state.interactionStart, state.interactionLabel),
              ]),
              future: [],
              dirty: true,
              saveStatus: 'dirty',
            }
          : {}),
      })
    },

    cancelInteraction: () => {
      const state = get()
      if (!state.interactionStart) return
      const changed = state.interactionStart !== state.scene
      set({
        scene: state.scene
          ? withEditorUi(state.interactionStart, state.scene)
          : state.interactionStart,
        interactionStart: null,
        ...(changed ? { dirty: true, saveStatus: 'dirty' as const } : {}),
      })
    },

    undo: () => {
      const state = get()
      const previous = state.past[state.past.length - 1]
      if (!previous || !state.scene) return

      const selectedIds = new Set(previous.selectedIds)
      set({
        scene: withEditorUi(previous.scene, state.scene),
        selectedIds,
        selectedId: previous.selectedId,
        selectionAnchorId: previous.selectedId,
        environmentSelected: previous.environmentSelected,
        past: state.past.slice(0, -1),
        future: [snapshot(state, state.scene, previous.label), ...state.future],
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
        scene: withEditorUi(next.scene, state.scene),
        selectedIds,
        selectedId: next.selectedId,
        selectionAnchorId: next.selectedId,
        environmentSelected: next.environmentSelected,
        past: capHistory([...state.past, snapshot(state, state.scene, next.label)]),
        future: state.future.slice(1),
        dirty: true,
        saveStatus: 'dirty',
        interactionStart: null,
      })
    },

    jumpToHistory: (index) => {
      const state = get()
      if (!state.scene || index < 0 || index >= state.past.length) return
      const target = state.past[index]
      const lastLabel = state.past[state.past.length - 1]?.label ?? 'editorHistoryCurrent'
      const current = snapshot(state, state.scene, lastLabel)
      // future 按“下一次重做”的顺序排列：目标之后的历史依次向前，最后是当前状态。
      const future: HistorySnapshot[] = []
      for (let cursor = index + 1; cursor < state.past.length; cursor += 1) {
        future.push({ ...state.past[cursor], label: state.past[cursor - 1].label })
      }
      future.push(current)
      set({
        scene: target.scene,
        selectedIds: new Set(target.selectedIds),
        selectedId: target.selectedId,
        selectionAnchorId: target.selectedId,
        environmentSelected: target.environmentSelected,
        past: state.past.slice(0, index),
        future,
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
