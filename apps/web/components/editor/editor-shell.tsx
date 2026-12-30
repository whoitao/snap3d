'use client'

import {
  composeSceneV3,
  computeSceneBudget,
  detectSceneCapabilityGate,
  detectSceneVersionGate,
  createDefaultScene,
  getNode,
  normalizeSceneForRuntime,
  SCENE_V3_SCHEMA_VERSION,
  type Scene,
  type SceneCapability,
  type SceneMaterial,
  type SceneValidationLimits,
  type SceneVersionGate as SceneVersionGateInfo,
} from '@snap3d/scene'
import type {
  AssetPresetView,
  PrimitiveShape,
  ProceduralShape,
  ProjectDetail,
  ProjectSummary,
  PublicAssetPreset,
  PublicEnvironment,
  PublicLight,
  PublicMaterial,
  PublicProjectType,
  RestoreProjectVersionResult,
  SaveProjectResult,
  SessionUser,
} from '@snap3d/shared'
import {
  ERROR_CODES,
  TEXTURE_CHANNELS,
  UNIT_TO_METERS,
  createDefaultSweepGeometry,
  formatWebMessage,
} from '@snap3d/shared'
import {
  ArrowLeft,
  BoxSelect,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Download,
  Eye,
  Film,
  Focus,
  Globe,
  Grid3x3,
  History,
  Lasso,
  ListOrdered,
  Magnet,
  Move,
  Redo2,
  RotateCw,
  Ruler,
  Rows2,
  Save,
  Scaling,
  ScanEye,
  Share2,
  Spline,
  Undo2,
  X,
} from 'lucide-react'
import Link from 'next/link'
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { useWebPreferences } from '@/components/preferences-provider'
import { useSceneModelCatalog } from '@/components/scene/use-scene-model-catalog'
import { SceneCapabilityGate } from '@/components/scene-capability-gate'
import { SceneVersionGate } from '@/components/scene-version-gate'
import { Toast } from '@/components/toast'
import { TruncatedText } from '@/components/truncated-text'
import { ApiError, apiFetch, apiUrl, buildWriteHeaders, cachedFetch } from '@/lib/api'
import { onDesktopMenu, recordRecentProject, revealInFolder, saveBlob } from '@/lib/desktop-bridge'
import {
  clearLocalDraft,
  isLocalDraftCompatible,
  loadLocalDraft,
  saveLocalDraft,
  savePendingGuestProject,
} from '@/lib/editor-storage'

import { captureEditorCanvas, EditorCanvas, renderEditorFrame } from './editor-canvas'
import { createCameraFromCurrentView } from './camera-actions'
import { EditorLoadingLogo } from './editor-loading-logo'
import { useEditorStore } from './editor-store'
import { HierarchyPanel } from './hierarchy-panel'
import { InspectorPanel } from './inspector-panel'
import { LibraryPanel, type LibraryTab } from './library-panel'
import { normalizeDraftForRuntime } from './normalize-draft'
import { NumberFieldUnitProvider } from './number-field'
import { PublishDialog } from './publish-dialog'
import { AdjustLastDialog } from './adjust-last-dialog'
import { CommandPalette, ShortcutHelp } from './commands/command-palette'
import { createEditorCommands } from './commands/registry'
import { executeCommand, useCommandKeyboard } from './commands/use-command-keyboard'
import { HistoryPanel } from './history-panel'
import { TimelinePanel } from './timeline-panel'
import { MarqueeOverlay } from './marquee-overlay'
import { SelectionFilterMenu } from './selection-filter-menu'
import { TransformHud } from './transform-hud'
import { useTransformSession } from './transform-session'
import {
  editorRenderSettingsFromPresentation,
  presentationFromEditorRenderSettings,
  useEditorRenderSettings,
} from './render-settings'
import { loadExplodeProgress, saveExplodeProgress, useEditorPreviewStore } from './preview-settings'
import { ExportDialog } from './export-dialog'
import { ImportModelDialog } from './import-model-dialog'
import {
  createImportedModelNodes,
  createLightNode,
  createLocalTemplateNodes,
  createPrimitiveNode,
  createProceduralNode,
  createSweepNode,
  ensureDefaultMaterial,
  instantiateAsset,
  type DragPayload,
} from './scene-factory'
import { SelectionTools } from './selection-tools'
import { SweepDrawOverlay } from './sweep-draw-overlay'
import { VersionDrawer } from './version-drawer'

interface EditorShellProps {
  project: ProjectDetail
  user: SessionUser | null
  /** guest：免登录模板编辑器，只写本地草稿，发布与云端保存需登录。 */
  mode?: 'cloud' | 'guest'
}

interface LibraryData {
  types: PublicProjectType[]
  assets: PublicAssetPreset[]
  /** 本人提交的素材（含待审/驳回）；公开目录仍由 assets 提供。 */
  myAssets: AssetPresetView[]
  materials: PublicMaterial[]
  environments: PublicEnvironment[]
  lights: PublicLight[]
}

const HIERARCHY_DEFAULT_WIDTH = 200
const HIERARCHY_MIN_WIDTH = 176
const HIERARCHY_MAX_WIDTH = 320
const INSPECTOR_WIDTH = 270
const STACKED_DOCK_WIDTH = 300
const DOCK_STRIP_WIDTH = 40
type DockLayout = 'columns' | 'stacked'
/** 临时暂停云端自动保存以降低数据库 Egress；本地草稿与手动保存不受影响。 */
const AUTO_CLOUD_SAVE_ENABLED = false
/** 恢复自动保存后的空闲防抖间隔：5 分钟。 */
const AUTO_CLOUD_DEBOUNCE_MS = 300_000
/** 公共目录数据缓存：项目类型变动少，素材目录更新更频繁。 */
const META_CACHE_TTL_MS = 300_000
const CATALOG_CACHE_TTL_MS = 60_000
/** 素材分页大小：首屏只取一页，其余在素材页签内懒加载。 */
const ASSET_PAGE_SIZE = 120

/** 保存/导出按项目类型配置校验，不能落回 parseSceneV3 写死的默认上限。 */
function writeLimitsFor(type: PublicProjectType | null): SceneValidationLimits | undefined {
  if (!type) return undefined
  return {
    maxNodes: type.config.sceneLimits.maxNodes,
    maxShadowLights: type.config.sceneLimits.maxShadowLights,
  }
}

/** 服务端缩小保护在 fields 里回传节点数，用于确认弹窗展示规模变化。 */
function parseNodeCount(value: string | undefined): number | null {
  if (value === undefined) return null
  const count = Number(value)
  return Number.isFinite(count) ? count : null
}

/**
 * 所有写入口（保存/副本/访客认领/离开页面/JSON 导出）统一把编辑底稿与
 * 渲染覆盖层合成为 v3；校验失败直接抛错，禁止把半成品写进服务端。
 */
function composeSceneForWrite(scene: Scene, limits?: SceneValidationLimits) {
  const composed = composeSceneV3(
    scene,
    presentationFromEditorRenderSettings(useEditorRenderSettings.getState()),
    limits,
  )
  if (composed.success === false) {
    const issue = composed.issues[0]
    throw new Error(
      `场景 v3 校验失败：${issue ? `${issue.path.join('.')} ${issue.message}` : '未知错误'}`,
    )
  }
  return composed.data
}

export function EditorShell({ project, user, mode = 'cloud' }: EditorShellProps) {
  const { messages } = useWebPreferences()
  const isGuest = mode === 'guest'

  const scene = useEditorStore((state) => state.scene)
  const selectedId = useEditorStore((state) => state.selectedId)
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const tool = useEditorStore((state) => state.tool)
  const space = useEditorStore((state) => state.space)
  const snapEnabled = useEditorStore((state) => state.snapEnabled)
  const gridVisible = useEditorStore((state) => state.gridVisible)
  const marqueeMode = useEditorStore((state) => state.marqueeMode)
  const measureMode = useEditorStore((state) => state.measureMode)
  const sweepDrawActive = useEditorStore((state) => state.sweepDrawActive)
  const timelineOpen = useEditorStore((state) => state.timelineOpen)
  const saveStatus = useEditorStore((state) => state.saveStatus)
  const dirty = useEditorStore((state) => state.dirty)
  const pastLength = useEditorStore((state) => state.past.length)
  const futureLength = useEditorStore((state) => state.future.length)

  const [library, setLibrary] = useState<LibraryData | null>(null)
  /** 素材列表分页状态：首屏一页，滚到底部再懒加载下一页。 */
  const [assetsHasMore, setAssetsHasMore] = useState(false)
  const [assetsLoadingMore, setAssetsLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState('')
  /** Q1 硬门槛：服务端/本地草稿版本高于当前客户端时阻断编辑器。 */
  const [versionGate, setVersionGate] = useState<SceneVersionGateInfo | null>(null)
  const [capabilityGate, setCapabilityGate] = useState<readonly SceneCapability[] | null>(null)
  const [projectName, setProjectName] = useState(project.name)
  const [revision, setRevision] = useState(project.revision)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [serverRevision, setServerRevision] = useState<number | null>(null)
  const [exportingPng, setExportingPng] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [guestSaving, setGuestSaving] = useState(false)
  const [publishOpen, setPublishOpen] = useState(false)
  const [versionsOpen, setVersionsOpen] = useState(false)
  const [saveDialogOpen, setSaveDialogOpen] = useState(false)
  /** 服务端拦截灾难性缩小后，等待用户确认的“保存前”节点数。 */
  const [shrinkConfirm, setShrinkConfirm] = useState<{
    existingNodes: number | null
    incomingNodes: number | null
    /** 用户本来点的就是「覆盖云端」时，确认后继续按覆盖流程重取 revision。 */
    overwrite: boolean
  } | null>(null)
  /** 桌面端导出成功后记录文件路径，Toast 提供「在文件夹中显示」。 */
  const [revealHint, setRevealHint] = useState<{ message: string; path: string } | null>(null)

  const fullPrecision = useEditorPreviewStore((state) => state.fullPrecision)
  const [dockOpen, setDockOpen] = useState(true)
  const [libraryOpen, setLibraryOpen] = useState(true)
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('materials')
  const [hierarchyOpen, setHierarchyOpen] = useState(true)
  const [inspectorOpen, setInspectorOpen] = useState(true)
  const [hierarchyWidth, setHierarchyWidth] = useState(HIERARCHY_DEFAULT_WIDTH)
  const [dockLayout, setDockLayout] = useState<DockLayout>('columns')
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [adjustOpen, setAdjustOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  /** 预览模式：隐藏全部编辑面板与浮层，只留画布；未发布也能检查成品效果。 */
  const [previewMode, setPreviewMode] = useState(false)

  const exportMenuRef = useRef<HTMLDetailsElement>(null)
  const cameraMenuRef = useRef<HTMLDetailsElement>(null)
  const revisionRef = useRef(project.revision)
  const projectTypeRef = useRef<PublicProjectType | null>(null)
  /** 当前项目是否已完成初始化；未完成前禁止任何自动保存，避免写进上一个项目的场景。 */
  const readyProjectIdRef = useRef<string | null>(null)
  const fallbackRef = useRef<Scene>(createDefaultScene({ projectType: project.projectTypeCode }))
  const savingRef = useRef(false)
  /** 自动保存被缩小保护拦截后暂停，直到用户手动保存成功。 */
  const autoSavePausedRef = useRef(false)
  const guestSavingRef = useRef(false)
  const allowUnloadRef = useRef(false)

  const projectType = projectTypeRef.current
  const unitScale = projectType?.config.exportDefaults.unitScale ?? 1
  const gridStep = projectType ? projectType.gridSize * UNIT_TO_METERS[projectType.unit] : 0.1

  const selectedNode = scene ? getNode(scene, selectedId) : null
  const selectedCamera = selectedNode?.type === 'camera' ? selectedNode : null
  const cameras = scene ? scene.nodes.filter((node) => node.type === 'camera') : []
  const activeCameraId = scene?.editor.activeCameraId ?? null

  const sceneLimits = projectType?.config.sceneLimits
  const deferredScene = useDeferredValue(scene)
  const modelCatalog = useSceneModelCatalog(deferredScene)

  /**
   * 编辑器只做轻量提示：不测字节、不生成逐节点明细，
   * 并用 deferred scene 避免拖拽/缩放时与交互帧抢时间。
   */
  const sceneBudget = useMemo(() => {
    if (!deferredScene) return null
    return computeSceneBudget(deferredScene, {
      limits: sceneLimits
        ? {
            maxNodes: sceneLimits.maxNodes,
            maxTriangles: sceneLimits.maxTriangles,
            maxShadowLights: sceneLimits.maxShadowLights,
          }
        : undefined,
      measureBytes: false,
      collectBreakdown: false,
      modelCatalog,
    })
  }, [deferredScene, sceneLimits, modelCatalog])

  const setSaveStatus = useEditorStore((state) => state.setSaveStatus)
  const selectNode = useEditorStore((state) => state.select)
  const xray = useEditorStore((state) => state.xray)

  // 预览模式下 Esc 直接退出，避免误以为页面卡住。
  useEffect(() => {
    if (!previewMode) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewMode(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [previewMode])

  // M1-8：面板宽度与编辑器偏好存 localStorage；场景级状态写回 scene.editor。
  useEffect(() => {
    const raw = window.localStorage.getItem('s3d.editor.ui')
    if (!raw) return
    try {
      const stored = JSON.parse(raw) as Record<string, unknown>
      if (typeof stored.hierarchyWidth === 'number') {
        setHierarchyWidth(
          Math.min(HIERARCHY_MAX_WIDTH, Math.max(HIERARCHY_MIN_WIDTH, stored.hierarchyWidth)),
        )
      }
      if (stored.dockLayout === 'columns' || stored.dockLayout === 'stacked') {
        setDockLayout(stored.dockLayout)
      }
      if (typeof stored.dockOpen === 'boolean') setDockOpen(stored.dockOpen)
      if (typeof stored.libraryOpen === 'boolean') setLibraryOpen(stored.libraryOpen)
      if (typeof stored.hierarchyOpen === 'boolean') setHierarchyOpen(stored.hierarchyOpen)
      if (typeof stored.inspectorOpen === 'boolean') setInspectorOpen(stored.inspectorOpen)
      const state = useEditorStore.getState()
      if (stored.xray === true) state.toggleXray()
      if (stored.snapEnabled === false) state.toggleSnap()
    } catch {
      // 损坏的本地偏好直接忽略。
    }
    // 仅在挂载时读取一次。
  }, [])

  useEffect(() => {
    const payload = {
      hierarchyWidth,
      dockLayout,
      dockOpen,
      libraryOpen,
      hierarchyOpen,
      inspectorOpen,
      xray,
      snapEnabled,
    }
    try {
      window.localStorage.setItem('s3d.editor.ui', JSON.stringify(payload))
    } catch {
      // 隐私模式写入失败不影响编辑。
    }
  }, [
    hierarchyWidth,
    dockLayout,
    dockOpen,
    libraryOpen,
    hierarchyOpen,
    inspectorOpen,
    xray,
    snapEnabled,
  ])

  // 拆解预览进度按项目记在本机：刷新后恢复上次位置，不写入场景、不进撤销栈。
  useEffect(() => {
    useEditorPreviewStore.getState().setExplodeProgress(loadExplodeProgress(project.id))
    return useEditorPreviewStore.subscribe((state, previous) => {
      if (state.explodeProgress === previous.explodeProgress) return
      saveExplodeProgress(project.id, state.explodeProgress)
    })
  }, [project.id])

  useEffect(() => {
    let cancelled = false

    // 切换项目时必须先清掉单例 store：否则上一个项目的场景会在异步加载期间
    // 被本地草稿/云端自动保存写进当前项目（表现为场景项目类型与项目不一致）。
    readyProjectIdRef.current = null
    autoSavePausedRef.current = false
    setLibrary(null)
    setShrinkConfirm(null)
    useEditorStore.getState().init(createDefaultScene({ projectType: project.projectTypeCode }))
    // 同路由切换项目时组件实例会被复用，同步重置修订号与名称，避免把旧项目状态带到新项目。
    revisionRef.current = project.revision
    setRevision(project.revision)
    setProjectName(project.name)
    setConflict(false)
    setServerRevision(null)
    setLoadError('')
    setActionError('')

    // Q1：v3 场景必须在 normalize 之前拦截；本构建支持到 v3。
    const serverGate = detectSceneVersionGate(project.scene, SCENE_V3_SCHEMA_VERSION)
    if (serverGate) {
      setVersionGate(serverGate)
      return () => {
        cancelled = true
      }
    }
    setVersionGate(null)

    const serverCapabilityGate = detectSceneCapabilityGate(project.scene)
    if (serverCapabilityGate.length > 0) {
      setCapabilityGate(serverCapabilityGate)
      return () => {
        cancelled = true
      }
    }
    setCapabilityGate(null)

    void (async () => {
      try {
        const query = `projectTypeId=${encodeURIComponent(project.projectTypeId)}`
        // 首屏并发从 6 个收敛为 3 个：项目类型 + 目录聚合 + 我的素材。
        const [typesResult, catalogResult, myAssetsResult] = await Promise.all([
          cachedFetch<{ items: PublicProjectType[] }>('/v1/project-types', META_CACHE_TTL_MS),
          cachedFetch<{
            assets: PublicAssetPreset[]
            materials: PublicMaterial[]
            environments: PublicEnvironment[]
            lights: PublicLight[]
          }>(`/v1/library/catalog?${query}&limit=${ASSET_PAGE_SIZE}`, CATALOG_CACHE_TTL_MS),
          isGuest
            ? Promise.resolve({ items: [] as AssetPresetView[] })
            : apiFetch<{ items: AssetPresetView[] }>(
                `/v1/library/my-assets?${query}&limit=100`,
              ).catch((caught) => {
                console.error('[snap3d-web] load own assets failed', caught)
                return { items: [] as AssetPresetView[] }
              }),
        ])
        const assetsResult = { items: catalogResult.assets }
        const materialsResult = { items: catalogResult.materials }
        const environmentsResult = { items: catalogResult.environments }
        const lightsResult = { items: catalogResult.lights }

        if (cancelled) return

        const type = typesResult.items.find((item) => item.id === project.projectTypeId)
        if (!type) {
          setLoadError(messages.editorLoadFailed)
          return
        }

        projectTypeRef.current = type
        const fallback = createDefaultScene({
          projectType: type.code,
          camera: type.config.defaultCamera,
        })
        fallbackRef.current = fallback

        const serverRuntime = normalizeSceneForRuntime(project.scene, fallback)
        let local = loadLocalDraft(project.id)
        if (local && !isLocalDraftCompatible(local, type.code)) {
          // 旧版跨项目污染留下的草稿：直接丢弃，回退服务端快照，避免用户一直看到别的场景。
          console.warn('[snap3d-web] discard local draft with mismatched project type', {
            projectId: project.id,
            expected: type.code,
          })
          clearLocalDraft(project.id)
          local = null
        }
        const localGate = local
          ? detectSceneVersionGate(local.scene, SCENE_V3_SCHEMA_VERSION)
          : null
        if (localGate) {
          setVersionGate(localGate)
          return
        }

        const localCapabilityGate = local ? detectSceneCapabilityGate(local.scene) : []
        if (localCapabilityGate.length > 0) {
          setCapabilityGate(localCapabilityGate)
          return
        }

        const localRuntime = local
          ? normalizeDraftForRuntime(
              local.scene,
              fallback,
              serverRuntime.presentation,
              writeLimitsFor(type),
            )
          : null
        if (local && !localRuntime) {
          // 结构损坏或旧版遗留的本地草稿：丢弃并回退服务端场景，
          // 避免反复触发 normalize 修复失败或把默认场景当成草稿载入。
          console.warn('[snap3d-web] discard invalid local draft', { projectId: project.id })
          clearLocalDraft(project.id)
          local = null
        }
        let initial = serverRuntime.scene
        let initialSelection: string | null = null
        let initialRuntime = serverRuntime

        if (
          local &&
          localRuntime &&
          local.baseRevision === project.revision &&
          (isGuest || new Date(local.savedAt).getTime() >= new Date(project.updatedAt).getTime())
        ) {
          initial = localRuntime.scene
          initialRuntime = localRuntime
          initialSelection = local.selectedId
        }

        // 渲染覆盖层以持久化 v3 为准；本地草稿只保存 v2 编辑底稿，不携带 v3 字段。
        const persistedPresentation = initialRuntime.v3
          ? initialRuntime.presentation
          : serverRuntime.presentation
        useEditorRenderSettings
          .getState()
          .attach(project.id, editorRenderSettingsFromPresentation(persistedPresentation))

        // 用 catalog 材质的贴图字段回填场景材质中为空的七个通道——
        // 场景创建时这些字段是 catalog 的快照副本，catalog 后续更新（如 admin 上传贴图）
        // 不会自动同步，这里在加载时补齐，避免用户看到空白。
        const catalogById = new Map(materialsResult.items.map((m) => [m.id, m.params] as const))
        for (const material of Object.values(initial.materials)) {
          if (!material.sourceMaterialId) continue
          const src = catalogById.get(material.sourceMaterialId)
          if (!src) continue
          for (const channel of TEXTURE_CHANNELS) {
            if (!material[channel] && src[channel]) material[channel] = src[channel]
          }
        }

        useEditorStore.getState().init(initial, initialSelection)
        setLibrary({
          types: typesResult.items,
          assets: assetsResult.items,
          myAssets: myAssetsResult.items,
          materials: materialsResult.items,
          environments: environmentsResult.items,
          lights: lightsResult.items,
        })
        setAssetsHasMore(assetsResult.items.length === ASSET_PAGE_SIZE)
        readyProjectIdRef.current = project.id
      } catch (caught) {
        if (!cancelled) {
          setLoadError(caught instanceof ApiError ? caught.message : messages.editorLoadFailed)
        }
      }
    })()

    return () => {
      cancelled = true
    }
    // 项目 ID / 类型只在进入编辑器时固定；语言切换不重新拉取素材。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id, project.projectTypeId, project.scene, project.revision, project.updatedAt]) // 本地自动保存：700ms 空闲后写入 draft，刷新可恢复。
  useEffect(() => {
    if (readyProjectIdRef.current !== project.id) return
    if (!scene || !dirty) return

    const timer = window.setTimeout(() => {
      saveLocalDraft(project.id, {
        scene,
        selectedId,
        savedAt: new Date().toISOString(),
        baseRevision: revisionRef.current,
      })
      setSaveStatus('local')
    }, 700)

    return () => window.clearTimeout(timer)
  }, [dirty, project.id, scene, selectedId, setSaveStatus])

  useEffect(() => {
    if (!dirty) return

    const handler = (event: BeforeUnloadEvent) => {
      if (allowUnloadRef.current) return
      event.preventDefault()
      event.returnValue = messages.editorUnsaved
    }

    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty, messages.editorUnsaved])

  const saveCloud = useCallback(
    async (
      overwrite = false,
      source: 'manual' | 'auto' = 'manual',
      options?: { allowSceneShrink?: boolean },
    ): Promise<boolean> => {
      if (readyProjectIdRef.current !== project.id) return false
      if (isGuest || !scene || savingRef.current) return false
      if (scene.projectType !== project.projectTypeCode) {
        // 双保险：禁止把其他项目类型的场景写进当前项目（服务端也会 400）。
        console.warn('[snap3d-web] refuse to save scene with mismatched project type', {
          projectId: project.id,
          expected: project.projectTypeCode,
          actual: scene.projectType,
        })
        setSaveStatus('error')
        return false
      }

      savingRef.current = true
      setSaveStatus('saving')
      setActionError('')

      try {
        const sceneToSave = composeSceneForWrite(scene, writeLimitsFor(projectTypeRef.current))
        let expected = revisionRef.current
        if (overwrite) {
          const latest = await apiFetch<ProjectSummary>(`/v1/projects/${project.id}/meta`)
          expected = latest.revision
          revisionRef.current = latest.revision
        }

        const saved = await apiFetch<SaveProjectResult>(`/v1/projects/${project.id}`, {
          method: 'PUT',
          headers: { 'If-Match': String(expected) },
          body: JSON.stringify({
            name: projectName.trim() || project.name,
            scene: sceneToSave,
            ...(options?.allowSceneShrink ? { allowSceneShrink: true } : {}),
          }),
        })

        revisionRef.current = saved.revision
        setRevision(saved.revision)
        setProjectName(saved.name)
        setConflict(false)
        setServerRevision(null)
        autoSavePausedRef.current = false
        useEditorStore.getState().markSaved()

        // 自动保存保持静默；手动保存成功才弹窗提示。
        if (source === 'manual') setSaveDialogOpen(true)

        saveLocalDraft(project.id, {
          scene,
          selectedId,
          savedAt: new Date().toISOString(),
          baseRevision: saved.revision,
        })
        return true
      } catch (caught) {
        if (caught instanceof ApiError && caught.code === ERROR_CODES.SCENE_SHRINK_BLOCKED) {
          // 缩小保护命中：自动保存暂停，手动保存必须先确认。
          autoSavePausedRef.current = true
          setSaveStatus('error')
          if (source === 'manual') {
            setShrinkConfirm({
              existingNodes: parseNodeCount(caught.fields?.existingNodes),
              incomingNodes: parseNodeCount(caught.fields?.incomingNodes),
              overwrite,
            })
            setActionError('')
          } else {
            setActionError(messages.editorSceneShrinkBlocked)
          }
          return false
        }

        // 只有 REVISION_MISMATCH 才是版本冲突；40906（能力不足）等其它 409
        // 走下方错误提示，避免误弹「云端版本已更新」冲突横幅。
        if (caught instanceof ApiError && caught.code === ERROR_CODES.REVISION_MISMATCH) {
          let latestRev: number | null = null
          try {
            const latest = await apiFetch<ProjectSummary>(`/v1/projects/${project.id}/meta`)
            latestRev = latest.revision
          } catch {
            // GET 失败也没关系，banner 还是会弹，只是不显示 serverRevision。
          }
          setServerRevision(latestRev)
          setConflict(true)
          setSaveStatus('conflict')
        } else {
          setSaveStatus('error')
          setActionError(caught instanceof ApiError ? caught.message : messages.editorSaveFailed)
        }
        return false
      } finally {
        savingRef.current = false
      }
    },
    [
      isGuest,
      messages.editorSaveFailed,
      messages.editorSceneShrinkBlocked,
      project.id,
      project.name,
      project.projectTypeCode,
      projectName,
      scene,
      selectedId,
      setSaveStatus,
    ],
  )

  // 通过 ref 调用最新的 saveCloud，避免定时器随每次编辑重建。
  const saveCloudRef = useRef(saveCloud)
  useEffect(() => {
    saveCloudRef.current = saveCloud
  }, [saveCloud])

  // 云端自动保存：当前已暂停；恢复后为停止编辑 5 分钟后静默同步（防抖）。
  // 冲突期间暂停，避免反复 409；等用户点三个选项之一后 conflict=false 再恢复。
  useEffect(() => {
    if (!AUTO_CLOUD_SAVE_ENABLED || isGuest || conflict) return

    let timer: number | undefined
    const run = () => {
      timer = undefined
      if (readyProjectIdRef.current !== project.id) return
      // 缩小保护命中后暂停自动保存，避免重复撞 409。
      if (autoSavePausedRef.current || savingRef.current) return
      if (!useEditorStore.getState().dirty) return
      void saveCloudRef.current(false, 'auto')
    }
    const schedule = () => {
      if (readyProjectIdRef.current !== project.id) return
      if (autoSavePausedRef.current) return
      if (!useEditorStore.getState().dirty) return
      if (timer) window.clearTimeout(timer)
      timer = window.setTimeout(run, AUTO_CLOUD_DEBOUNCE_MS)
    }

    // 每次场景或脏标记变化都重置计时器，只有停手后才落盘。
    const unsubscribe = useEditorStore.subscribe((state, prev) => {
      if (state.scene !== prev.scene || state.dirty !== prev.dirty) schedule()
    })
    schedule()

    return () => {
      unsubscribe()
      if (timer) window.clearTimeout(timer)
    }
  }, [conflict, isGuest, project.id])

  // 离开页面前尽力 flush 一次云端（keepalive 确保请求发出），同时保留本地草稿兜底。
  useEffect(() => {
    if (readyProjectIdRef.current !== project.id) return
    if (!dirty || !scene || isGuest) return

    const flush = () => {
      saveLocalDraft(project.id, {
        scene,
        selectedId,
        savedAt: new Date().toISOString(),
        baseRevision: revisionRef.current,
      })
      if (!savingRef.current) {
        let sceneToSave: ReturnType<typeof composeSceneForWrite>
        try {
          sceneToSave = composeSceneForWrite(scene, writeLimitsFor(projectTypeRef.current))
        } catch {
          return
        }
        const url = apiUrl(`/v1/projects/${project.id}`)
        const headers = buildWriteHeaders()
        headers.set('If-Match', String(revisionRef.current))
        const payload = JSON.stringify({
          name: projectName.trim() || project.name,
          scene: sceneToSave,
        })
        const init: RequestInit = {
          method: 'PUT',
          credentials: 'include',
          headers,
          body: payload,
        }
        // keepalive 请求体上限 64KiB：放得下才用，大场景退回普通请求（本地草稿仍兜底）。
        if (new TextEncoder().encode(payload).byteLength <= 60 * 1024) {
          void fetch(url, { ...init, keepalive: true }).catch(() =>
            fetch(url, init).catch(() => undefined),
          )
        } else {
          void fetch(url, init).catch(() => undefined)
        }
      }
    }

    window.addEventListener('pagehide', flush)
    return () => window.removeEventListener('pagehide', flush)
  }, [dirty, scene, selectedId, isGuest, project.id, project.name, projectName])

  const discardLocal = useCallback(async () => {
    try {
      const latest = await apiFetch<ProjectDetail>(`/v1/projects/${project.id}`)
      const gate = detectSceneVersionGate(latest.scene, SCENE_V3_SCHEMA_VERSION)
      if (gate) {
        setVersionGate(gate)
        return
      }

      const latestCapabilityGate = detectSceneCapabilityGate(latest.scene)
      if (latestCapabilityGate.length > 0) {
        setCapabilityGate(latestCapabilityGate)
        return
      }

      const restored = normalizeSceneForRuntime(latest.scene, fallbackRef.current)
      revisionRef.current = latest.revision
      setRevision(latest.revision)
      setProjectName(latest.name)
      setConflict(false)
      setServerRevision(null)
      autoSavePausedRef.current = false
      clearLocalDraft(project.id)
      useEditorRenderSettings
        .getState()
        .adopt(project.id, editorRenderSettingsFromPresentation(restored.presentation))
      useEditorStore.getState().init(restored.scene, null)
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : messages.editorSaveFailed)
    }
  }, [messages.editorSaveFailed, project.id])

  /** A6：恢复成功后用服务端快照刷新编辑器；历史保留，可 Cmd+Z 撤销。 */
  const handleVersionRestored = useCallback(
    (result: RestoreProjectVersionResult) => {
      const gate = detectSceneVersionGate(result.project.scene, SCENE_V3_SCHEMA_VERSION)
      if (gate) {
        setVersionGate(gate)
        setVersionsOpen(false)
        return
      }

      const restoredCapabilityGate = detectSceneCapabilityGate(result.project.scene)
      if (restoredCapabilityGate.length > 0) {
        setCapabilityGate(restoredCapabilityGate)
        setVersionsOpen(false)
        return
      }

      const restored = normalizeSceneForRuntime(result.project.scene, fallbackRef.current)
      revisionRef.current = result.project.revision
      setRevision(result.project.revision)
      setProjectName(result.project.name)
      setConflict(false)
      setServerRevision(null)
      autoSavePausedRef.current = false
      clearLocalDraft(project.id)
      useEditorRenderSettings
        .getState()
        .adopt(project.id, editorRenderSettingsFromPresentation(restored.presentation))
      useEditorStore.getState().applyScene(restored.scene)
      useEditorStore.getState().select(null)
      useEditorStore.getState().markSaved()
      setVersionsOpen(false)
      setNotice(
        formatWebMessage(messages.editorVersionRestored, { version: result.version.version }),
      )
    },
    [messages.editorVersionRestored, project.id],
  )

  const saveCopy = useCallback(async () => {
    if (!scene) return

    try {
      const sceneToSave = composeSceneForWrite(scene, writeLimitsFor(projectTypeRef.current))
      const copy = await apiFetch<ProjectSummary>('/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          name: `${projectName.trim() || project.name} 副本`.slice(0, 120),
          projectTypeId: project.projectTypeId,
          description: project.description,
          scene: sceneToSave,
        }),
      })

      setNotice(messages.editorConflictCopyCreated)
      window.location.href = `/editor/${copy.id}`
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : messages.editorSaveFailed)
    }
  }, [
    messages.editorConflictCopyCreated,
    messages.editorSaveFailed,
    project.description,
    project.name,
    project.projectTypeId,
    projectName,
    scene,
  ])

  const handleExportPng = useCallback(async () => {
    if (!scene || exportingPng) return

    setExportingPng(true)
    setActionError('')

    try {
      // D13.6：按需渲染下先用最新场景强制重绘，再读取画布。
      await renderEditorFrame()
      const source = captureEditorCanvas()
      if (!source) throw new Error('canvas unavailable')

      // 输出 1920×1080，按 16:9 cover 裁剪，避免拉伸。
      const target = document.createElement('canvas')
      target.width = 1920
      target.height = 1080
      const context = target.getContext('2d')
      if (!context) throw new Error('canvas context unavailable')

      const destinationRatio = 16 / 9
      const sourceRatio = source.width / source.height
      let sx = 0
      let sy = 0
      let sw = source.width
      let sh = source.height
      if (sourceRatio > destinationRatio) {
        sw = source.height * destinationRatio
        sx = (source.width - sw) / 2
      } else {
        sh = source.width / destinationRatio
        sy = (source.height - sh) / 2
      }
      context.drawImage(source, sx, sy, sw, sh, 0, 0, target.width, target.height)

      const blob = await new Promise<Blob | null>((resolve) =>
        target.toBlob((value) => resolve(value), 'image/png'),
      )
      if (!blob) throw new Error('png encode failed')

      const base = (projectName.trim() || 'snap3d').replace(/[^\w\u4e00-\u9fa5-]+/g, '-')
      const outputName = `${base}-${Date.now()}.png`
      const outcome = await saveBlob(blob, outputName)
      if (outcome.saved) {
        setNotice(messages.editorExportPng)
        setRevealHint(
          outcome.path ? { message: messages.editorExportPng, path: outcome.path } : null,
        )
      }
    } catch {
      setActionError(messages.editorExportPngFailed)
    } finally {
      setExportingPng(false)
    }
  }, [exportingPng, messages.editorExportPng, messages.editorExportPngFailed, projectName, scene])

  const handleExportJson = useCallback(async () => {
    if (!scene) return

    setActionError('')

    try {
      const sceneToExport = composeSceneForWrite(scene, writeLimitsFor(projectTypeRef.current))
      const blob = new Blob([JSON.stringify(sceneToExport, null, 2)], {
        type: 'application/json',
      })
      const base = (projectName.trim() || 'snap3d').replace(/[^\w\u4e00-\u9fa5-]+/g, '-')
      const outputName = `${base}-${Date.now()}.snap3d.json`
      const outcome = await saveBlob(blob, outputName)
      if (outcome.saved) {
        setNotice(messages.editorExportJson)
        setRevealHint(
          outcome.path ? { message: messages.editorExportJson, path: outcome.path } : null,
        )
      }
    } catch {
      setActionError(messages.editorExportJsonFailed)
    }
  }, [messages.editorExportJson, messages.editorExportJsonFailed, projectName, scene])

  // 桌面端菜单：快捷键由原生菜单承接，这里只负责执行编辑器动作。
  useEffect(() => {
    return onDesktopMenu((action) => {
      switch (action) {
        case 'new':
          window.location.assign('/workspace?new=1')
          break
        case 'save':
          void saveCloud(conflict)
          break
        case 'save-as':
          void handleExportJson()
          break
        case 'export':
          setExportOpen(true)
          break
        case 'publish':
          if (!isGuest) setPublishOpen(true)
          break
      }
    })
  }, [conflict, handleExportJson, isGuest, saveCloud])

  // 桌面端：把当前项目登记到原生菜单的「最近项目」，改名后防抖同步。
  useEffect(() => {
    if (isGuest) return
    const id = window.setTimeout(() => {
      recordRecentProject(project.id, projectName.trim() || project.name)
    }, 800)
    return () => window.clearTimeout(id)
  }, [isGuest, project.id, project.name, projectName])

  const handleImportedModel = useCallback(
    (payload: {
      model: { id: string }
      template: Parameters<typeof createImportedModelNodes>[0]['template']
      name: string
      materialStrategy: Parameters<typeof createImportedModelNodes>[0]['materialStrategy']
    }) => {
      const current = useEditorStore.getState().scene
      if (!current) return
      const fallbackMaterialId = Object.entries(current.materials).find(
        ([, material]) => material.sourceMaterialId === null,
      )?.[0]
      const instantiation = createImportedModelNodes({
        template: payload.template,
        modelId: payload.model.id,
        name: payload.name,
        drop: [0, 0, 0],
        materialStrategy: payload.materialStrategy,
        fallbackMaterialId,
      })
      useEditorStore
        .getState()
        .insertNodes(instantiation.nodes, instantiation.materials, [instantiation.rootId])
      setNotice(messages.editorImportDone.replace('{name}', payload.name))
      setImportOpen(false)
    },
    [messages.editorImportDone],
  )

  const handleLocalImportedModel = useCallback(
    (payload: {
      template: Parameters<typeof createLocalTemplateNodes>[0]['template']
      name: string
      materialStrategy: Parameters<typeof createLocalTemplateNodes>[0]['materialStrategy']
    }) => {
      const current = useEditorStore.getState().scene
      if (!current) return
      const fallbackMaterialId = Object.entries(current.materials).find(
        ([, material]) => material.sourceMaterialId === null,
      )?.[0]
      const instantiation = createLocalTemplateNodes({
        template: payload.template,
        name: payload.name,
        drop: [0, 0, 0],
        materialStrategy: payload.materialStrategy,
        fallbackMaterialId,
      })
      useEditorStore
        .getState()
        .insertNodes(instantiation.nodes, instantiation.materials, [instantiation.rootId])
      setNotice(messages.editorImportDone.replace('{name}', payload.name))
      setImportOpen(false)
    },
    [messages.editorImportDone],
  )

  const handleGuestSave = useCallback(async () => {
    if (!isGuest || !scene || guestSavingRef.current) return

    guestSavingRef.current = true
    setGuestSaving(true)
    setActionError('')

    try {
      const sceneToSave = composeSceneForWrite(scene, writeLimitsFor(projectTypeRef.current))
      if (user) {
        const created = await apiFetch<ProjectSummary>('/v1/projects', {
          method: 'POST',
          body: JSON.stringify({
            name: projectName.trim() || project.name,
            projectTypeId: project.projectTypeId,
            scene: sceneToSave,
          }),
        })

        // 导航前清除 dirty，避免 beforeunload 提示拦截跳转。
        allowUnloadRef.current = true
        useEditorStore.getState().markSaved()
        clearLocalDraft(project.id)
        window.location.href = `/editor/${created.id}`
        return
      }

      savePendingGuestProject({
        name: projectName.trim() || project.name,
        projectTypeId: project.projectTypeId,
        scene: sceneToSave as unknown as Scene,
        savedAt: new Date().toISOString(),
      })
      allowUnloadRef.current = true
      useEditorStore.getState().markSaved()
      window.location.href = `/login?next=${encodeURIComponent('/workspace?claim=1')}`
    } catch (caught) {
      setActionError(caught instanceof ApiError ? caught.message : messages.editorSaveFailed)
      guestSavingRef.current = false
      setGuestSaving(false)
    }
  }, [
    isGuest,
    messages.editorSaveFailed,
    project.id,
    project.name,
    project.projectTypeId,
    projectName,
    scene,
    user,
  ])

  const addPrimitive = useCallback(
    (shape: PrimitiveShape, position: [number, number, number] = [0, 0, 0]) => {
      const current = useEditorStore.getState().scene
      if (!current) return

      const ensured = ensureDefaultMaterial(current)
      const labels: Record<PrimitiveShape, string> = {
        box: messages.editorPrimitiveBox,
        wedge: messages.editorPrimitiveWedge,
        sphere: messages.editorPrimitiveSphere,
        cylinder: messages.editorPrimitiveCylinder,
        cone: messages.editorPrimitiveCone,
        torus: messages.editorPrimitiveTorus,
        plane: messages.editorPrimitivePlane,
        capsule: messages.editorPrimitiveCapsule,
        roundedBox: messages.editorPrimitiveRoundedBox,
        trapezoidWall: messages.editorPrimitiveTrapezoidWall,
        cylinderWall: messages.editorPrimitiveCylinderWall,
        dome: messages.editorPrimitiveDome,
      }

      const node = createPrimitiveNode({
        shape,
        name: labels[shape],
        position,
        materialId: ensured.materialId,
        unitScale,
      })

      useEditorStore.getState().applyScene({
        ...ensured.scene,
        nodes: [...ensured.scene.nodes, node],
      })
      useEditorStore.getState().select(node.id)
    },
    [messages, unitScale],
  )

  const addProcedural = useCallback(
    (shape: ProceduralShape, position: [number, number, number] = [0, 0, 0]) => {
      const current = useEditorStore.getState().scene
      if (!current) return

      const ensured = ensureDefaultMaterial(current)
      const labels: Record<ProceduralShape, string> = {
        hyperbolicParaboloid: messages.editorSurfaceHyperbolicParaboloid,
        hyperboloidOneSheet: messages.editorSurfaceHyperboloidOneSheet,
        hyperboloidTwoSheet: messages.editorSurfaceHyperboloidTwoSheet,
        helicoid: messages.editorSurfaceHelicoid,
        surfaceOfRevolution: messages.editorSurfaceRevolution,
        threadedFastener: messages.editorSurfaceThreadedFastener,
        involuteGear: messages.editorSurfaceInvoluteGear,
        rack: messages.editorSurfaceRack,
        sprocket: messages.editorSurfaceSprocket,
        shaft: messages.editorSurfaceShaft,
        extrusionProfile: messages.editorSurfaceExtrusionProfile,
        bearing: messages.editorSurfaceBearing,
        wall: messages.editorSurfaceWall,
      }

      const node = createProceduralNode({
        shape,
        name: labels[shape],
        position,
        materialId: ensured.materialId,
        unitScale,
      })

      useEditorStore.getState().applyScene({
        ...ensured.scene,
        nodes: [...ensured.scene.nodes, node],
      })
      useEditorStore.getState().select(node.id)
    },
    [messages, unitScale],
  )

  /** 曲线管：默认形状直接落地；绘制工具则传入世界支点。 */
  const addSweep = useCallback(
    (position: [number, number, number] = [0, 0, 0]) => {
      const current = useEditorStore.getState().scene
      if (!current) return

      const ensured = ensureDefaultMaterial(current)
      const node = createSweepNode({
        name: messages.editorSweep,
        position,
        materialId: ensured.materialId,
      })

      useEditorStore.getState().applyScene({
        ...ensured.scene,
        nodes: [...ensured.scene.nodes, node],
      })
      useEditorStore.getState().select(node.id)
    },
    [messages.editorSweep],
  )

  /** 绘制完成：把世界支点换算成节点局部坐标，节点原点放在支点重心。 */
  const addSweepFromPoints = useCallback(
    (worldPoints: Array<[number, number, number]>) => {
      const current = useEditorStore.getState().scene
      if (!current || worldPoints.length < 2) return

      const ensured = ensureDefaultMaterial(current)
      const count = worldPoints.length
      const center: [number, number, number] = [
        worldPoints.reduce((sum, point) => sum + point[0], 0) / count,
        worldPoints.reduce((sum, point) => sum + point[1], 0) / count,
        worldPoints.reduce((sum, point) => sum + point[2], 0) / count,
      ]
      const geometry = {
        ...createDefaultSweepGeometry(),
        points: worldPoints.map(
          (point) =>
            [
              Number((point[0] - center[0]).toFixed(6)),
              Number((point[1] - center[1]).toFixed(6)),
              Number((point[2] - center[2]).toFixed(6)),
            ] as [number, number, number],
        ),
      }
      const node = createSweepNode({
        name: messages.editorSweep,
        position: center,
        materialId: ensured.materialId,
        geometry,
        ground: false,
      })

      useEditorStore.getState().applyScene({
        ...ensured.scene,
        nodes: [...ensured.scene.nodes, node],
      })
      useEditorStore.getState().select(node.id)
    },
    [messages.editorSweep],
  )

  const addAsset = useCallback(
    (asset: PublicAssetPreset, position: [number, number, number] = [0, 0, 0]) => {
      const current = useEditorStore.getState().scene
      if (!current || !library) return

      const material = asset.materialId
        ? library.materials.find((item) => item.id === asset.materialId)
        : undefined
      const instantiated = instantiateAsset({
        asset,
        material,
        drop: position,
        unitScale,
      })

      useEditorStore.getState().applyScene({
        ...current,
        materials: { ...current.materials, ...instantiated.materials },
        nodes: [...current.nodes, ...instantiated.nodes],
      })
      useEditorStore.getState().select(instantiated.rootId)
    },
    [library, unitScale],
  )

  /** C1a：保存成功后无需整包重拉目录，直接把待审素材插到「我的素材」顶部。 */
  const handleAssetCreated = useCallback(
    (asset: AssetPresetView) => {
      setLibrary((current) =>
        current
          ? {
              ...current,
              myAssets: [asset, ...current.myAssets.filter((item) => item.id !== asset.id)],
            }
          : current,
      )
      setLibraryTab('assets')
      setLibraryOpen(true)
      setNotice(messages.editorSaveAsAssetSuccess)
    },
    [messages.editorSaveAsAssetSuccess],
  )

  /** P1-2：素材分页懒加载，滚动到底部追加下一页。 */
  const loadMoreAssets = useCallback(async () => {
    if (!library || assetsLoadingMore || !assetsHasMore) return
    setAssetsLoadingMore(true)
    try {
      const query = `projectTypeId=${encodeURIComponent(project.projectTypeId)}`
      const offset = library.assets.length
      const page = await cachedFetch<{ items: PublicAssetPreset[] }>(
        `/v1/library/assets?${query}&limit=${ASSET_PAGE_SIZE}&offset=${offset}`,
        CATALOG_CACHE_TTL_MS,
      )
      setLibrary((current) =>
        current ? { ...current, assets: [...current.assets, ...page.items] } : current,
      )
      setAssetsHasMore(page.items.length === ASSET_PAGE_SIZE)
    } catch {
      // 加载更多失败时保留现有列表，用户可再次触发。
    } finally {
      setAssetsLoadingMore(false)
    }
  }, [assetsHasMore, assetsLoadingMore, library, project.projectTypeId])

  const addLight = useCallback(
    (light: PublicLight, position: [number, number, number] = [0, 2, 0]) => {
      const current = useEditorStore.getState().scene
      if (!current) return

      const node = createLightNode(light, position)
      useEditorStore.getState().applyScene({
        ...current,
        nodes: [...current.nodes, node],
      })
      useEditorStore.getState().select(node.id)
    },
    [],
  )

  const applyMaterial = useCallback((source: PublicMaterial) => {
    const state = useEditorStore.getState()
    const current = state.scene
    const selected = current ? getNode(current, state.selectedId) : null
    if (!current || !selected || selected.type !== 'mesh') return

    const currentMaterialId = selected.materialId
    const currentNodeMaterial = currentMaterialId ? current.materials[currentMaterialId] : null
    const shared = currentMaterialId
      ? current.nodes.some(
          (node) =>
            node.id !== selected.id &&
            node.type === 'mesh' &&
            node.materialId === currentMaterialId,
        )
      : false

    let materialId: string
    let materials = current.materials
    if (currentNodeMaterial && currentNodeMaterial.sourceMaterialId === source.id && !shared) {
      // 同一网格重复应用同一素材：用素材库最新参数刷新自己这份快照。
      materialId = currentMaterialId!
      materials = {
        ...materials,
        [materialId]: { ...source.params, name: source.name, sourceMaterialId: source.id },
      }
    } else {
      // 每次应用都建独立快照，各网格后续调参互不影响。
      materialId = `mat_${Math.random().toString(36).slice(2, 14).padEnd(12, '0')}`
      const material: SceneMaterial = {
        name: source.name,
        sourceMaterialId: source.id,
        ...source.params,
      }
      materials = { ...materials, [materialId]: material }
    }

    state.applyScene({
      ...current,
      materials,
      nodes: current.nodes.map((node) =>
        node.id === selected.id ? { ...node, materialId } : node,
      ),
    })
  }, [])

  const applyEnvironment = useCallback(
    (environment: PublicEnvironment) => {
      const state = useEditorStore.getState()
      const current = state.scene
      if (!current) return

      state.applyScene({
        ...current,
        environment: {
          environmentId: environment.key,
          background: environment.config.background,
          exposure: environment.config.exposure,
          toneMapping: environment.config.toneMapping,
        },
      })
      setNotice(messages.editorEnvironmentApplied)
    },
    [messages.editorEnvironmentApplied],
  )

  const handleDrop = useCallback(
    (payload: DragPayload, position: [number, number, number]) => {
      if (payload.kind === 'primitive') addPrimitive(payload.shape, position)
      if (payload.kind === 'procedural') addProcedural(payload.shape, position)
      if (payload.kind === 'sweep') addSweep(position)
      if (payload.kind === 'light' && library) {
        const light = library.lights.find((item) => item.id === payload.lightId)
        if (light) addLight(light, position)
      }
      if (payload.kind === 'asset' && library) {
        const asset =
          library.assets.find((item) => item.id === payload.assetId) ??
          library.myAssets.find((item) => item.id === payload.assetId)
        if (asset) {
          addAsset(
            'description' in asset
              ? asset
              : { ...asset, description: null, locale: '', translated: false },
            position,
          )
        }
      }
    },
    [addAsset, addLight, addPrimitive, addProcedural, addSweep, library],
  )

  const focusSelected = useCallback(() => {
    window.dispatchEvent(new Event('s3d:focus-selected'))
  }, [])

  // 导出/相机菜单：点击外部或 Esc 收起。
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      const exportMenu = exportMenuRef.current
      const cameraMenu = cameraMenuRef.current
      if (exportMenu?.open && !exportMenu.contains(target)) exportMenu.open = false
      if (cameraMenu?.open && !cameraMenu.contains(target)) cameraMenu.open = false
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (exportMenuRef.current) exportMenuRef.current.open = false
      if (cameraMenuRef.current) cameraMenuRef.current.open = false
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const toggleMarquee = useCallback((mode: 'box' | 'lasso') => {
    const state = useEditorStore.getState()
    state.setMeasureMode(false)
    state.setMarqueeMode(state.marqueeMode === mode ? null : mode)
  }, [])

  const toggleMeasure = useCallback(() => {
    const state = useEditorStore.getState()
    const next = !state.measureMode
    state.setMarqueeMode(null)
    state.setMeasureMode(next)
    if (!next) state.clearMeasurements()
  }, [])

  const commands = useMemo(
    () =>
      createEditorCommands({
        messages,
        save: () => void saveCloud(conflict),
        focusSelected,
        openPalette: () => setPaletteOpen(true),
        openHelp: () => setHelpOpen(true),
        openHistory: () => setHistoryOpen(true),
        openAdjustLast: () => setAdjustOpen(true),
        startTransform: (mode) => useTransformSession.getState().requestTransform(mode),
        toggleMeasure,
        toggleBoxSelect: () => toggleMarquee('box'),
        toggleLassoSelect: () => toggleMarquee('lasso'),
      }),
    [conflict, focusSelected, messages, saveCloud, toggleMarquee, toggleMeasure],
  )

  const isDialogOpen = useCallback(
    () =>
      paletteOpen ||
      adjustOpen ||
      helpOpen ||
      publishOpen ||
      versionsOpen ||
      importOpen ||
      exportOpen ||
      saveDialogOpen ||
      shrinkConfirm !== null,
    [
      adjustOpen,
      exportOpen,
      helpOpen,
      importOpen,
      paletteOpen,
      publishOpen,
      saveDialogOpen,
      shrinkConfirm,
      versionsOpen,
    ],
  )

  useCommandKeyboard(commands, isDialogOpen)

  if (versionGate) {
    return <SceneVersionGate gate={versionGate} backTo={isGuest ? 'home' : 'workspace'} />
  }

  if (capabilityGate) {
    return (
      <SceneCapabilityGate capabilities={capabilityGate} backTo={isGuest ? 'home' : 'workspace'} />
    )
  }

  if (loadError) {
    return (
      <main className="editor-loading">
        <p>{loadError}</p>
        <Link className="button button-primary" href="/workspace">
          {messages.editorBackWorkspace}
        </Link>
      </main>
    )
  }

  if (!scene || !library || !projectType) {
    return (
      <main className="editor-loading">
        <EditorLoadingLogo />
        <p>{messages.editorLoading}</p>
      </main>
    )
  }

  const backLabel = isGuest ? messages.editorBackHome : messages.editorBackWorkspace
  const triangleLimit = sceneLimits?.maxTriangles
  const budgetOver = sceneBudget ? !sceneBudget.ok : false
  const budgetStats = sceneBudget
    ? formatWebMessage(triangleLimit ? messages.editorStatsWithLimit : messages.editorStats, {
        nodes: sceneBudget.totals.nodes,
        triangles: sceneBudget.totals.triangles,
        limit: triangleLimit ?? 0,
      })
    : formatWebMessage(messages.editorStats, {
        nodes: scene.nodes.length,
        triangles: 0,
      })
  const runExport = (action: () => void) => {
    if (exportMenuRef.current) exportMenuRef.current.open = false
    action()
  }

  const closeCameraMenu = () => {
    if (cameraMenuRef.current) cameraMenuRef.current.open = false
  }

  /** D9.3：工具栏入口与层级面板共用同一取景逻辑，创建后立即选中并设为活动相机。 */
  const addCameraFromView = () => {
    const camera = createCameraFromCurrentView(scene, messages.editorCamera)
    useEditorStore.getState().addNodes([camera], { select: camera.id })
    useEditorStore.getState().setActiveCamera(camera.id, { record: false })
  }

  const duplicateSelectedCamera = () => {
    if (!selectedCamera) return
    const cloneId = useEditorStore.getState().duplicateNode(selectedCamera.id)
    if (cloneId) useEditorStore.getState().setActiveCamera(cloneId, { record: false })
  }

  const deleteSelectedCamera = () => {
    if (!selectedCamera) return
    useEditorStore.getState().removeNodes([selectedCamera.id])
  }

  const selectCamera = (id: string) => {
    const state = useEditorStore.getState()
    state.select(id)
    state.setActiveCamera(id)
  }

  const isStackedDock = dockLayout === 'stacked'
  const showSplitter = hierarchyOpen && inspectorOpen && !isStackedDock
  const dockWidth = isStackedDock
    ? STACKED_DOCK_WIDTH
    : (hierarchyOpen ? hierarchyWidth : DOCK_STRIP_WIDTH) +
      (inspectorOpen ? INSPECTOR_WIDTH : DOCK_STRIP_WIDTH) +
      (showSplitter ? 4 : 0)
  const dockStyle = { '--dock-width': `${dockWidth}px` } as CSSProperties
  /* 画布铺满工作区，面板浮在其上；折叠时变量归零，供视口右上角按钮定位。 */
  const bodyStyle = {
    '--dock-width': `${dockOpen ? dockWidth : 0}px`,
  } as CSSProperties
  const hierarchyStyle = { '--hierarchy-width': `${hierarchyWidth}px` } as CSSProperties

  const startDockResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!showSplitter) return
    event.preventDefault()

    const startX = event.clientX
    const startWidth = hierarchyWidth
    const handleMove = (moveEvent: PointerEvent) => {
      setHierarchyWidth(
        Math.min(
          HIERARCHY_MAX_WIDTH,
          Math.max(HIERARCHY_MIN_WIDTH, startWidth + moveEvent.clientX - startX),
        ),
      )
    }
    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerup', handleUp)
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerup', handleUp)
  }

  return (
    <div className={previewMode ? 'editor-shell is-previewing' : 'editor-shell'}>
      <header className="editor-topbar">
        <div className="editor-doc">
          <input
            className="editor-project-name"
            value={projectName}
            maxLength={120}
            onChange={(event) => setProjectName(event.target.value)}
            onBlur={() => {
              if (!projectName.trim()) setProjectName(project.name)
            }}
          />
        </div>

        <Link
          className="editor-back"
          href={isGuest ? '/' : '/workspace'}
          title={backLabel}
          aria-label={backLabel}
        >
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>

        <div className="editor-toolbar">
          <div className="tool-group">
            {(
              [
                ['translate', messages.editorToolTranslate, 'W', Move],
                ['rotate', messages.editorToolRotate, 'E', RotateCw],
                ['scale', messages.editorToolScale, 'R', Scaling],
              ] as const
            ).map(([value, label, hint, Icon]) => (
              <button
                type="button"
                key={value}
                className={tool === value ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
                onClick={() => useEditorStore.getState().setTool(value)}
                title={`${label} (${hint})`}
                aria-label={label}
              >
                <Icon size={15} aria-hidden="true" />
              </button>
            ))}
          </div>

          <div className="tool-group">
            <button
              type="button"
              className={
                space === 'local' ? 'tool-button is-icon is-active' : 'tool-button is-icon'
              }
              onClick={() =>
                useEditorStore.getState().setSpace(space === 'world' ? 'local' : 'world')
              }
              title={space === 'world' ? messages.editorSpaceWorld : messages.editorSpaceLocal}
              aria-label={space === 'world' ? messages.editorSpaceWorld : messages.editorSpaceLocal}
            >
              <Globe size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={snapEnabled ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
              onClick={() => useEditorStore.getState().toggleSnap()}
              title={messages.editorSnap}
              aria-label={messages.editorSnap}
            >
              <Magnet size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={gridVisible ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
              onClick={() => useEditorStore.getState().toggleGrid()}
              title={messages.editorGrid}
              aria-label={messages.editorGrid}
            >
              <Grid3x3 size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={
                marqueeMode === 'box' ? 'tool-button is-icon is-active' : 'tool-button is-icon'
              }
              onClick={() => toggleMarquee('box')}
              title={messages.editorBoxSelect}
              aria-label={messages.editorBoxSelect}
              aria-pressed={marqueeMode === 'box'}
            >
              <BoxSelect size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={
                marqueeMode === 'lasso' ? 'tool-button is-icon is-active' : 'tool-button is-icon'
              }
              onClick={() => toggleMarquee('lasso')}
              title={messages.editorLassoSelect}
              aria-label={messages.editorLassoSelect}
              aria-pressed={marqueeMode === 'lasso'}
            >
              <Lasso size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={xray ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
              onClick={() => useEditorStore.getState().toggleXray()}
              title={messages.editorXray}
              aria-label={messages.editorXray}
              aria-pressed={xray}
            >
              <ScanEye size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={measureMode ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
              onClick={toggleMeasure}
              title={measureMode ? messages.editorMeasureExit : messages.editorMeasure}
              aria-label={measureMode ? messages.editorMeasureExit : messages.editorMeasure}
              aria-pressed={measureMode}
            >
              <Ruler size={15} aria-hidden="true" />
            </button>
            <SelectionFilterMenu />
            <button
              type="button"
              className={sweepDrawActive ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
              onClick={() => useEditorStore.getState().setSweepDrawActive(!sweepDrawActive)}
              title={messages.editorToolSweep}
              aria-label={messages.editorToolSweep}
            >
              <Spline size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={timelineOpen ? 'tool-button is-icon is-active' : 'tool-button is-icon'}
              onClick={() => useEditorStore.getState().toggleTimeline()}
              title={messages.editorTimeline}
              aria-label={messages.editorTimeline}
              aria-pressed={timelineOpen}
            >
              <Film size={15} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className="tool-button is-icon"
            onClick={focusSelected}
            title={messages.editorFocus}
            aria-label={messages.editorFocus}
          >
            <Focus size={15} aria-hidden="true" />
          </button>

          <div className="editor-camera-entry">
            <details className="editor-menu is-camera-menu" ref={cameraMenuRef}>
              <summary
                className="tool-button"
                title={messages.editorCamera}
                aria-label={messages.editorCamera}
                aria-haspopup="menu"
              >
                <Camera size={15} aria-hidden="true" />
                <ChevronDown size={12} className="editor-menu-chevron" aria-hidden="true" />
              </summary>
              <div
                className="editor-menu-list"
                role="menu"
                style={{ maxHeight: 320, overflowY: 'auto' }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    addCameraFromView()
                    closeCameraMenu()
                  }}
                >
                  {messages.editorCameraNew}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!selectedCamera}
                  onClick={() => {
                    duplicateSelectedCamera()
                    closeCameraMenu()
                  }}
                >
                  {messages.editorCameraDuplicate}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  disabled={!selectedCamera}
                  onClick={() => {
                    deleteSelectedCamera()
                    closeCameraMenu()
                  }}
                >
                  {messages.editorDeleteNode}
                </button>
                {cameras.map((camera) => (
                  <button
                    type="button"
                    role="menuitem"
                    key={camera.id}
                    aria-current={camera.id === activeCameraId ? 'true' : undefined}
                    onClick={() => {
                      selectCamera(camera.id)
                      closeCameraMenu()
                    }}
                  >
                    {camera.id === activeCameraId
                      ? `${camera.name} · ${messages.editorCameraActive}`
                      : camera.name}
                  </button>
                ))}
              </div>
            </details>
          </div>
          <SelectionTools scene={scene} />
        </div>

        {isGuest && <span className="editor-guest-badge">{messages.editorGuestBadge}</span>}

        {isGuest && <TruncatedText className="editor-guest-hint" text={messages.editorGuestHint} />}

        <div className="editor-topbar-actions">
          <div className="editor-icon-group">
            <button
              type="button"
              className="icon-button"
              title={messages.editorUndo}
              aria-label={messages.editorUndo}
              disabled={pastLength === 0}
              onClick={() => useEditorStore.getState().undo()}
            >
              <Undo2 size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              title={messages.editorRedo}
              aria-label={messages.editorRedo}
              disabled={futureLength === 0}
              onClick={() => useEditorStore.getState().redo()}
            >
              <Redo2 size={15} aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            className="button button-ghost button-sm button--icon"
            title={messages.editorHistoryPanel}
            aria-label={messages.editorHistoryPanel}
            onClick={() => setHistoryOpen(true)}
          >
            <ListOrdered size={14} aria-hidden="true" />
          </button>

          <button
            type="button"
            className="button button-ghost button-sm button--icon"
            title={messages.previewProject}
            aria-label={messages.previewProject}
            onClick={() => {
              // 进入预览前清空选中，避免画布上残留变换手柄。
              useEditorStore.getState().clearSelection()
              setPreviewMode(true)
            }}
          >
            <Eye size={14} aria-hidden="true" />
          </button>

          {isGuest ? (
            <button
              type="button"
              className="button button-primary button-sm"
              title={guestSaving ? messages.editorGuestSaving : messages.editorGuestSave}
              disabled={guestSaving}
              onClick={() => void handleGuestSave()}
            >
              <span className="button-label">
                {guestSaving ? messages.editorGuestSaving : messages.editorGuestSave}
              </span>
            </button>
          ) : (
            <>
              <button
                type="button"
                className="button button-ghost button-sm button--icon"
                title={messages.editorVersions}
                aria-label={messages.editorVersions}
                onClick={() => setVersionsOpen(true)}
              >
                <History size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="button button-ghost button-sm button--icon"
                disabled={saveStatus === 'saving'}
                onClick={() => void saveCloud(conflict)}
                title={
                  saveStatus === 'saving'
                    ? messages.editorSaving
                    : conflict
                      ? messages.editorConflictOverwrite
                      : messages.editorSave
                }
                aria-label={
                  saveStatus === 'saving'
                    ? messages.editorSaving
                    : conflict
                      ? messages.editorConflictOverwrite
                      : messages.editorSave
                }
              >
                <Save size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="button button-primary button-sm button--icon"
                title={messages.editorPublish}
                aria-label={messages.editorPublish}
                onClick={() => setPublishOpen(true)}
              >
                <Share2 size={14} aria-hidden="true" />
              </button>
            </>
          )}

          <details className="editor-menu" ref={exportMenuRef}>
            <summary
              className="button button-ghost button-sm button--icon"
              title={messages.editorExport}
              aria-label={messages.editorExport}
            >
              <Download size={14} aria-hidden="true" />
              <ChevronDown size={14} className="editor-menu-chevron" aria-hidden="true" />
            </summary>
            <div className="editor-menu-list" role="menu">
              <button
                type="button"
                role="menuitem"
                onClick={() =>
                  runExport(() => {
                    setExportOpen(true)
                  })
                }
              >
                {messages.editorExportDialogTitle}
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={exportingPng}
                onClick={() => runExport(() => void handleExportPng())}
              >
                {messages.editorExportPng}
              </button>
              <button type="button" role="menuitem" onClick={() => runExport(handleExportJson)}>
                {messages.editorExportJson}
              </button>
            </div>
          </details>

          {user && (
            <Link
              className="editor-account"
              href="/user"
              title={user.displayName}
              aria-label={messages.accountTitle}
            >
              <span aria-hidden="true">{user.displayName.slice(0, 1).toUpperCase()}</span>
            </Link>
          )}
        </div>
      </header>

      {(notice || actionError) && (
        <Toast
          message={actionError || notice}
          tone={actionError ? 'error' : 'success'}
          closeLabel={messages.cancel}
          action={
            !actionError && revealHint && revealHint.message === notice
              ? {
                  label: messages.desktopRevealInFolder,
                  onClick: () => {
                    void revealInFolder(revealHint.path)
                  },
                }
              : undefined
          }
          onClose={() => {
            setNotice('')
            setActionError('')
            setRevealHint(null)
          }}
        />
      )}

      {conflict && (
        <div className="editor-conflict" role="alert">
          <div>
            <strong>{messages.editorConflictTitle}</strong>
            <p>
              {messages.editorConflictDesc}
              {serverRevision !== null && (
                <span className="editor-conflict-versions">
                  {`（当前 rev ${revisionRef.current} · 云端 rev ${serverRevision}）`}
                </span>
              )}
            </p>
          </div>
          <div className="editor-conflict-actions">
            <button
              type="button"
              className="button button-primary button-sm"
              onClick={() => void saveCloud(true)}
            >
              {messages.editorConflictOverwrite}
            </button>
            <button
              type="button"
              className="button button-ghost button-sm"
              onClick={() => void saveCopy()}
            >
              {messages.editorConflictSaveCopy}
            </button>
            <button
              type="button"
              className="button button-ghost button-sm"
              onClick={() => void discardLocal()}
            >
              {messages.editorConflictDiscard}
            </button>
          </div>
        </div>
      )}

      <div
        className={libraryOpen ? 'editor-body' : 'editor-body is-library-collapsed'}
        style={bodyStyle}
      >
        <LibraryPanel
          scene={scene}
          selectedNode={selectedNode}
          assets={library.assets}
          assetsHasMore={assetsHasMore}
          assetsLoadingMore={assetsLoadingMore}
          onLoadMoreAssets={() => void loadMoreAssets()}
          myAssets={library.myAssets}
          materials={library.materials}
          environments={library.environments}
          lights={library.lights}
          onAddPrimitive={(shape) => addPrimitive(shape, [0, 0, 0])}
          onAddProcedural={(shape) => addProcedural(shape, [0, 0, 0])}
          onAddSweep={() => addSweep([0, 0, 0])}
          projectTypeCode={projectType.code}
          onAddAsset={(asset) => addAsset(asset, [0, 0, 0])}
          onApplyMaterial={applyMaterial}
          onApplyEnvironment={applyEnvironment}
          onAddLight={(light) => addLight(light, [0, 2, 0])}
          onImportModel={() => setImportOpen(true)}
          tab={libraryTab}
          onTabChange={setLibraryTab}
          onCollapse={() => setLibraryOpen(false)}
        />

        {!libraryOpen && (
          <button
            type="button"
            className="editor-library-toggle"
            title={messages.editorExpand}
            aria-label={messages.editorExpand}
            onClick={() => setLibraryOpen(true)}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
        )}

        <section className="editor-viewport">
          <EditorCanvas
            scene={scene}
            environments={library.environments}
            gridStep={gridStep}
            onDrop={handleDrop}
          />
          <MarqueeOverlay />
          <TransformHud />
          {measureMode && <div className="measure-hint">{messages.editorMeasureHint}</div>}

          {sweepDrawActive && (
            <SweepDrawOverlay
              onFinish={(points) => {
                addSweepFromPoints(points)
                useEditorStore.getState().setSweepDrawActive(false)
              }}
              onCancel={() => useEditorStore.getState().setSweepDrawActive(false)}
            />
          )}

          <button
            type="button"
            className="editor-dock-toggle"
            title={dockOpen ? messages.editorCollapse : messages.editorExpand}
            aria-label={dockOpen ? messages.editorCollapse : messages.editorExpand}
            aria-expanded={dockOpen}
            onClick={() => setDockOpen((value) => !value)}
          >
            {dockOpen ? (
              <ChevronRight size={14} aria-hidden="true" />
            ) : (
              <ChevronLeft size={14} aria-hidden="true" />
            )}
          </button>
          {dockOpen && (
            <button
              type="button"
              className="editor-dock-layout-toggle"
              title={
                isStackedDock ? messages.editorDockSwitchColumns : messages.editorDockSwitchStacked
              }
              aria-label={
                isStackedDock ? messages.editorDockSwitchColumns : messages.editorDockSwitchStacked
              }
              onClick={() => setDockLayout(isStackedDock ? 'columns' : 'stacked')}
            >
              {isStackedDock ? (
                <Columns2 size={14} aria-hidden="true" />
              ) : (
                <Rows2 size={14} aria-hidden="true" />
              )}
            </button>
          )}

          {previewMode && (
            <button
              type="button"
              className="editor-preview-exit"
              onClick={() => setPreviewMode(false)}
            >
              <X size={14} aria-hidden="true" />
              <span>{messages.editorPreviewExit}</span>
            </button>
          )}
        </section>

        <aside
          className={
            dockOpen
              ? isStackedDock
                ? 'editor-dock is-stacked'
                : 'editor-dock'
              : 'editor-dock is-collapsed'
          }
          style={dockStyle}
          aria-hidden={!dockOpen}
        >
          {dockOpen && (
            <>
              {hierarchyOpen ? (
                <div className="editor-dock-col is-hierarchy" style={hierarchyStyle}>
                  <HierarchyPanel
                    scene={scene}
                    environments={library.environments}
                    onCollapse={() => setHierarchyOpen(false)}
                  />
                </div>
              ) : (
                <div className="editor-dock-strip">
                  <button
                    type="button"
                    title={messages.editorExpand}
                    aria-label={`${messages.editorExpand} ${messages.editorHierarchy}`}
                    onClick={() => setHierarchyOpen(true)}
                  >
                    <ChevronLeft size={13} aria-hidden="true" />
                    <span>{messages.editorHierarchy}</span>
                  </button>
                </div>
              )}

              {showSplitter && (
                <div
                  className="editor-dock-splitter"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={`${messages.editorHierarchy} / ${messages.editorInspector}`}
                  onPointerDown={startDockResize}
                  onDoubleClick={() => setHierarchyWidth(HIERARCHY_DEFAULT_WIDTH)}
                />
              )}

              {inspectorOpen ? (
                <div className="editor-dock-col is-inspector">
                  <NumberFieldUnitProvider metersPerUnit={UNIT_TO_METERS[projectType.displayUnit]}>
                    <InspectorPanel
                      scene={scene}
                      node={selectedNode}
                      materials={library.materials}
                      environmentPresetName={
                        library.environments.find(
                          (item) => item.key === scene.environment.environmentId,
                        )?.name ?? null
                      }
                      projectId={project.id}
                      projectType={projectType}
                      environments={library.environments}
                      isGuest={isGuest}
                      onAssetCreated={handleAssetCreated}
                      onCollapse={() => setInspectorOpen(false)}
                    />
                  </NumberFieldUnitProvider>
                </div>
              ) : (
                <div className="editor-dock-strip is-end">
                  <button
                    type="button"
                    title={messages.editorExpand}
                    aria-label={`${messages.editorExpand} ${messages.editorInspector}`}
                    onClick={() => setInspectorOpen(true)}
                  >
                    <ChevronLeft size={13} aria-hidden="true" />
                    <span>{messages.editorInspector}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </aside>
      </div>

      {timelineOpen && scene && (
        <TimelinePanel scene={scene} onClose={() => useEditorStore.getState().toggleTimeline()} />
      )}

      <footer className="editor-footer">
        <TruncatedText
          className="editor-footer-user"
          text={user?.displayName ?? messages.editorGuestBadge}
        />
        <span className="editor-footer-copy">
          © 2026-现在 @
          <a href="https://github.com/whoitao/snap3d" target="_blank" rel="noreferrer">
            whoitao
          </a>
        </span>
        <div className="editor-footer-right">
          {!fullPrecision &&
            scene?.nodes.some(
              (node) => node.type === 'mesh' && node.geometry.kind === 'procedural',
            ) && <span className="editor-preview-badge">{messages.editorPreviewSimplified}</span>}
          <span
            className={`editor-stats${budgetOver ? ' is-over' : ''}`}
            title={budgetOver ? messages.editorBudgetOver : undefined}
          >
            {budgetStats}
            {budgetOver && (
              <span className="editor-stats-warning"> · {messages.editorBudgetOver}</span>
            )}
          </span>
          <span className="editor-footer-rev">rev {revision}</span>
          <details className="editor-help">
            <summary
              title={messages.editorShortcutsTitle}
              aria-label={messages.editorShortcutsTitle}
            >
              ?
            </summary>
            <div className="editor-help-panel">
              <p>{messages.editorShortcuts}</p>
              <ShortcutHelp commands={commands} />
            </div>
          </details>
        </div>
      </footer>

      {publishOpen && !isGuest && scene && (
        <PublishDialog
          project={project}
          user={user}
          scene={scene}
          presentation={presentationFromEditorRenderSettings(useEditorRenderSettings.getState())}
          environments={library?.environments ?? []}
          limits={sceneLimits}
          beforePublish={() => saveCloud(false)}
          onLocateNode={(id) => {
            selectNode(id)
            setPublishOpen(false)
            // 场景状态是同步写入 store 的，定位事件可以在关闭弹窗后立即触发。
            window.dispatchEvent(new Event('s3d:focus-selected'))
          }}
          onClose={() => setPublishOpen(false)}
          onPublished={() => setNotice(messages.editorPublished)}
        />
      )}

      {versionsOpen && !isGuest && (
        <VersionDrawer
          projectId={project.id}
          scene={scene}
          revision={revisionRef.current}
          onClose={() => setVersionsOpen(false)}
          onRestored={handleVersionRestored}
        />
      )}

      {importOpen && (
        <ImportModelDialog
          projectId={isGuest ? null : project.id}
          onImported={handleImportedModel}
          onLocalImported={handleLocalImportedModel}
          onClose={() => setImportOpen(false)}
        />
      )}

      {exportOpen && scene && projectType && (
        <ExportDialog
          scene={scene}
          environments={library?.environments ?? []}
          projectName={projectName}
          defaults={projectType.config.exportDefaults}
          selectedIds={[...selectedIds]}
          onClose={() => setExportOpen(false)}
          onExported={(notice, path) => {
            setNotice(notice)
            setRevealHint(path ? { message: notice, path } : null)
          }}
          onError={(message) => setActionError(message)}
        />
      )}

      <ConfirmDialog
        open={shrinkConfirm !== null}
        title={messages.editorSceneShrinkTitle}
        message={
          shrinkConfirm
            ? formatWebMessage(messages.editorSceneShrinkBody, {
                existing: shrinkConfirm.existingNodes ?? '—',
                incoming: shrinkConfirm.incomingNodes ?? '—',
              })
            : undefined
        }
        confirmLabel={messages.editorSave}
        cancelLabel={messages.cancel}
        tone="danger"
        onConfirm={() => {
          const overwrite = shrinkConfirm?.overwrite ?? false
          setShrinkConfirm(null)
          void saveCloudRef.current(overwrite, 'manual', { allowSceneShrink: true })
        }}
        onClose={() => {
          setShrinkConfirm(null)
          autoSavePausedRef.current = true
          setSaveStatus('dirty')
          setActionError(messages.editorSceneShrinkBlocked)
        }}
      />

      <ConfirmDialog
        open={saveDialogOpen}
        title={messages.editorSaved}
        confirmLabel={messages.confirm}
        onConfirm={() => setSaveDialogOpen(false)}
        onClose={() => setSaveDialogOpen(false)}
      />

      <CommandPalette
        open={paletteOpen}
        commands={commands}
        onRun={executeCommand}
        onClose={() => setPaletteOpen(false)}
      />

      <AdjustLastDialog open={adjustOpen} onClose={() => setAdjustOpen(false)} />

      {historyOpen && <HistoryPanel onClose={() => setHistoryOpen(false)} />}

      {helpOpen && (
        <div
          className="command-palette-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setHelpOpen(false)
          }}
        >
          <div
            className="shortcut-help-dialog"
            role="dialog"
            aria-modal="true"
            aria-label={messages.editorShortcutsTitle}
          >
            <header className="shortcut-help-head">
              <h2>{messages.editorShortcutsTitle}</h2>
              <button
                type="button"
                className="icon-button tiny"
                aria-label={messages.cancel}
                title={messages.cancel}
                onClick={() => setHelpOpen(false)}
              >
                ×
              </button>
            </header>
            <ShortcutHelp commands={commands} />
          </div>
        </div>
      )}
    </div>
  )
}
