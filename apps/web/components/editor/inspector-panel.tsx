'use client'

import {
  TONE_MAPPINGS,
  TEXTURE_CHANNELS,
  TEXTURE_UPLOAD_MIME_TYPES,
  REVOLUTION_PROFILES,
  FASTENER_HEAD_TYPES,
  FASTENER_PART_TYPES,
  FASTENER_THREAD_GRADES,
  EXTRUSION_SERIES,
  EXTRUSION_SERIES_SPECS,
  SWEEP_POINT_MAX,
  SWEEP_POINT_MIN,
  SWEEP_RADIAL_SEGMENTS_MAX,
  SWEEP_RADIAL_SEGMENTS_MIN,
  SWEEP_TUBULAR_SEGMENTS_MAX,
  UNIT_TO_METERS,
  WALL_OPENING_MARGIN,
  WALL_OPENING_MAX,
  WALL_OPENING_MIN_GAP,
  WALL_OPENING_MIN_SIZE,
  resolveTextureTransform,
  applyMaterialSurfacePreset,
  hasPhysicalMaterialParams,
  formatWebMessage,
  fitWallOpenings,
  fitWedgeOpenings,
  fitTrapezoidWallOpenings,
  fitCylinderWallOpenings,
  cylinderWallArcLength,
  wallOpeningHeight,
  visibleFastenerParamKeys,
  validateWallOpenings,
  validateWedgeOpenings,
  validateTrapezoidWallOpenings,
  validateCylinderWallOpenings,
  wallProfileCeiling,
  fastenerPlanFromGeometry,
  getGeometryDefinition,
  hasWallOpenings,
  isSweepGeometry,
  type AssetPresetView,
  type EditableGeometry,
  type FastenerHeadType,
  type FastenerPartType,
  type FastenerThreadGrade,
  type ExtrusionSeries,
  type MaterialSide,
  type PublicEnvironment,
  type PublicMaterial,
  type PublicProjectType,
  type RevolutionProfile,
  type SweepCurveMode,
  type SweepGeometry,
  type TextureChannel,
  type TextureTransform,
  type CylinderWallGeometry,
  type TrapezoidWallGeometry,
  type WallGeometry,
  type WallOpening,
  type WedgeGeometry,
} from '@snap3d/shared'
import {
  bevelEditableEdges,
  canLinkSource,
  canReparent,
  changeMotionType,
  createDefaultExplodeConfig,
  createDefaultMotion,
  createSceneId,
  createThreeGeometry,
  editableMeshTriangleCount,
  expandLinkedInstances,
  getNode,
  isLinkedGroup,
  extrudeEditableFaces,
  insetEditableFaces,
  isCustomGeometry,
  isModelGeometry,
  mergeEditableVertices,
  separateEditableFaces,
  subdivideEditableFaces,
  transformEditableVertices,
  MODIFIER_LIMITS,
  readAutoDoorConfig,
  readExplodeConfig,
  readMotionConfig,
  RENDER_POST_EFFECT_ORDER,
  type AutoDoorConfig,
  type BooleanModifier,
  type ClipModifier,
  type CustomGeometry,
  type MeshSceneNodeV3,
  type ModelGeometry,
  type Modifier,
  type MotionConfig,
  type MotionType,
  type RenderProfilePostEffect,
  type Scene,
  type SceneBackground,
  type SceneMaterial,
  type SceneNode,
  type SceneWalk,
} from '@snap3d/scene'
import {
  AppWindow,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  ClipboardCopy,
  DoorOpen,
  Copy,
  Eye,
  EyeOff,
  Link2,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  Trash2,
  Ungroup,
  Unlink,
  Unlock,
  Upload,
} from 'lucide-react'
import {
  Children,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import * as THREE from 'three'

import { ApiError } from '@/lib/api'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { FieldHelp } from '@/components/field-help'
import { useWebPreferences } from '@/components/preferences-provider'
import { SelectField, type SelectOption } from '@/components/select-field'
import { TruncatedText } from '@/components/truncated-text'
import { storageUrl } from '@/lib/storage'
import { TextureUploadValidationError, uploadEditorTexture } from '@/lib/texture-upload'

import { buildCompositeAsset, copyToClipboard } from './composite-export'
import { getSelectedNodes, useEditorStore } from './editor-store'
import { buildWalkWorld, hasWalkGround } from '../share/walk-collision'
import { useWalkModelBoxes } from '../share/use-walk-model-boxes'
import { readEditorView } from './editor-view'
import {
  convertNodeToEditable,
  customGeometryFromEditableMesh,
  editableMeshFromNode,
  rotationMatrix,
  scalingMatrix,
  selectionVertices,
  translationMatrix,
  writeEditableMeshToNode,
} from './mesh-edit-actions'
import { meshElementCount, useMeshEditStore } from './mesh-edit-store'
import { NumberField } from './number-field'
import { fitPathPoints } from './motion-path-tools'
import { useEditorPreviewStore } from './preview-settings'
import {
  buildSceneMaterialOptionSet,
  pinSceneMaterialOptions,
  withMaterialThumbnails,
} from './material-options'
import { useEditorRenderSettings } from './render-settings'
import { resetGeometryToDefaults } from './scene-factory'
import { SaveAsAssetButton } from './save-as-asset'
import { useModelManifest } from '@/components/scene/use-model-mesh'
import { resolveModelScope } from '@/lib/model-loader'

const DEFAULT_AUTO_DOOR: AutoDoorConfig = {
  hinge: 'min',
  openAngleDeg: 90,
  openDistance: 2.2,
  closeDistance: 3.2,
  autoClose: true,
}

/** 长度类几何参数：属性面板按 displayUnit 换算，旋转/缩放/段数不换算。 */
const DISPLAY_LENGTH_PARAM_KEYS = new Set([
  'width',
  'height',
  'depth',
  'radius',
  'radiusTop',
  'radiusBottom',
  'tube',
  'length',
  'diameter',
  'pitch',
  'threadLength',
  'module',
  'faceWidth',
  'keywayWidth',
  'keywayDepth',
  'rollerDiameter',
  'thickness',
  'topRadius',
  'outerDiameter',
  'ballDiameter',
  'size',
])

const roundLength = (value: number): number => Number(value.toFixed(6))

function displayUnitOf(projectType?: PublicProjectType | null): string {
  return projectType?.displayUnit ?? 'm'
}

/** 内部米制 → 显示单位的倍数（m = 1、cm = 100、mm = 1000）。 */
function displayFactorOf(projectType?: PublicProjectType | null): number {
  return 1 / UNIT_TO_METERS[projectType?.displayUnit ?? 'm']
}

/**
 * 父级下拉按层级展示：按场景树先序排列，并带上完整树的深度用于缩进。
 * 只输出候选节点，深度仍按整棵树计算，避免被过滤掉的祖先让层级看起来错乱。
 */
function buildParentOptions(
  scene: Scene,
  candidates: readonly SceneNode[],
): Array<{ value: string; label: string; depth: number }> {
  const allowed = new Set(candidates.map((item) => item.id))
  const childrenByParent = new Map<string, SceneNode[]>()
  for (const item of scene.nodes) {
    if (!item.parentId) continue
    const siblings = childrenByParent.get(item.parentId)
    if (siblings) siblings.push(item)
    else childrenByParent.set(item.parentId, [item])
  }

  const options: Array<{ value: string; label: string; depth: number }> = []
  const walk = (nodes: readonly SceneNode[], depth: number) => {
    for (const child of nodes) {
      if (allowed.has(child.id)) options.push({ value: child.id, label: child.name, depth })
      walk(childrenByParent.get(child.id) ?? [], depth + 1)
    }
  }
  walk(
    scene.nodes.filter((item) => !item.parentId),
    0,
  )
  return options
}

/**
 * 操作数下拉：按场景树先序排列，缩进展示层级，并在层级中插入不可选的分组标题行。
 * 只有传入的候选网格可选，祖先分组仅作上下文提示，便于区分同名节点。
 */
function buildOperandOptions(scene: Scene, candidates: readonly SceneNode[]): SelectOption[] {
  const allowed = new Set(candidates.map((item) => item.id))
  const byId = new Map(scene.nodes.map((item) => [item.id, item]))
  const ancestorIds = new Set<string>()
  for (const candidate of candidates) {
    let parentId = candidate.parentId
    while (parentId && !ancestorIds.has(parentId)) {
      ancestorIds.add(parentId)
      parentId = byId.get(parentId)?.parentId ?? null
    }
  }
  const childrenByParent = new Map<string, SceneNode[]>()
  for (const item of scene.nodes) {
    if (!item.parentId) continue
    const siblings = childrenByParent.get(item.parentId)
    if (siblings) siblings.push(item)
    else childrenByParent.set(item.parentId, [item])
  }

  const options: SelectOption[] = []
  const walk = (nodes: readonly SceneNode[], depth: number) => {
    for (const child of nodes) {
      if (child.type === 'group' && ancestorIds.has(child.id)) {
        options.push({
          value: `group:${child.id}`,
          label: child.name,
          depth,
          header: true,
        })
      }
      if (allowed.has(child.id)) {
        options.push({ value: child.id, label: child.name, depth })
      }
      walk(childrenByParent.get(child.id) ?? [], depth + 1)
    }
  }
  walk(
    scene.nodes.filter((item) => !item.parentId),
    0,
  )
  return options
}

function VectorField({
  label,
  value,
  onChange,
  onAxisChange,
  step = 0.01,
  min,
  mixed,
  action,
  layout = 'inline',
}: {
  label: string
  value: [number, number, number]
  onChange: (value: [number, number, number]) => void
  onAxisChange?: (index: number, value: number) => void
  step?: number
  min?: number
  mixed?: [boolean, boolean, boolean]
  action?: ReactNode
  /** rows：标签占 1/3 宽，X/Y/Z 纵向排列在右侧 2/3。 */
  layout?: 'inline' | 'rows'
}) {
  return (
    <div className={`vector-field${layout === 'rows' ? ' is-rows' : ''}`}>
      <div className="vector-label-row">
        <TruncatedText className="vector-label" text={label} />
        {action}
      </div>
      <div className="vector-inputs">
        {(['x', 'y', 'z'] as const).map((axis, index) => (
          <NumberField
            key={axis}
            label={axis.toUpperCase()}
            axis={axis}
            value={value[index]}
            step={step}
            min={min}
            mixed={mixed?.[index]}
            onChange={(next) => {
              if (onAxisChange) {
                onAxisChange(index, next)
                return
              }
              const copy: [number, number, number] = [...value]
              copy[index] = next
              onChange(copy)
            }}
          />
        ))}
      </div>
    </div>
  )
}

function EulerField({
  label,
  rotation,
  onChange,
  mixed,
  layout = 'inline',
}: {
  label: string
  rotation: [number, number, number, number]
  onChange: (value: [number, number, number, number]) => void
  mixed?: [boolean, boolean, boolean]
  layout?: 'inline' | 'rows'
}) {
  const quaternion = new THREE.Quaternion(...rotation)
  const euler = new THREE.Euler().setFromQuaternion(quaternion, 'XYZ')
  const degrees: [number, number, number] = [
    THREE.MathUtils.radToDeg(euler.x),
    THREE.MathUtils.radToDeg(euler.y),
    THREE.MathUtils.radToDeg(euler.z),
  ]

  return (
    <VectorField
      label={label}
      value={degrees}
      step={1}
      mixed={mixed}
      layout={layout}
      onChange={(next) => {
        const nextEuler = new THREE.Euler(
          THREE.MathUtils.degToRad(next[0]),
          THREE.MathUtils.degToRad(next[1]),
          THREE.MathUtils.degToRad(next[2]),
          'XYZ',
        )
        const nextQuaternion = new THREE.Quaternion().setFromEuler(nextEuler).normalize()
        onChange([nextQuaternion.x, nextQuaternion.y, nextQuaternion.z, nextQuaternion.w])
      }}
    />
  )
}

interface TextureOption {
  path: string
  label: string
}

/**
 * 贴图槽在网格中的列位置决定弹窗展开方向：
 * 首列向右、末列向左、中间列居中。列数从实际 grid 计算，布局变化时自动回退。
 */
function resolveTextureSlotColumn(trigger: HTMLElement): { index: number; count: number } {
  const slot = trigger.closest<HTMLElement>('.texture-slot')
  const grid = slot?.parentElement
  if (!slot || !grid) return { index: 0, count: 1 }

  const columns =
    getComputedStyle(grid).gridTemplateColumns.split(/\s+/).filter(Boolean).length || 1
  const slots = Array.from(grid.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.classList.contains('texture-slot'),
  )
  const rowTop = slot.getBoundingClientRect().top
  const row = slots.filter((item) => Math.abs(item.getBoundingClientRect().top - rowTop) < 1)
  const index = Math.max(0, row.indexOf(slot))

  return { index, count: columns }
}

function TextureSlot({
  label,
  value,
  options,
  onChange,
  mixed = false,
  onUpload,
}: {
  label: string
  value: string | null | undefined
  options: TextureOption[]
  onChange: (value: string | null) => void
  mixed?: boolean
  onUpload?: (file: File) => Promise<string>
}) {
  const { messages } = useWebPreferences()
  const [open, setOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [menuStyle, setMenuStyle] = useState<{ top: number; left: number } | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const openMenu = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    // 先给出贴住触发按钮的初始位置，等菜单渲染后再按列对齐并收敛到视口内。
    setMenuStyle({ top: rect.bottom + 4, left: rect.left })
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const menu = menuRef.current
    if (!trigger || !menu) return

    const rect = trigger.getBoundingClientRect()
    const menuRect = menu.getBoundingClientRect()
    const { index, count } = resolveTextureSlotColumn(trigger)
    const margin = 8

    let left: number
    if (count <= 1 || index <= 0) {
      left = rect.left
    } else if (index >= count - 1) {
      left = rect.right - menuRect.width
    } else {
      left = rect.left + rect.width / 2 - menuRect.width / 2
    }
    left = Math.max(margin, Math.min(left, window.innerWidth - menuRect.width - margin))

    let top = rect.bottom + 4
    if (top + menuRect.height > window.innerHeight - margin) {
      const above = rect.top - menuRect.height - 4
      top =
        above >= margin ? above : Math.max(margin, window.innerHeight - menuRect.height - margin)
    }

    setMenuStyle({ top, left })
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const close = () => setOpen(false)
    // 菜单自身滚动不关闭；页面或属性面板滚动时收起，避免固定定位的菜单脱离槽位。
    const onScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return
      close()
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  const handleFile = async (file: File) => {
    if (!onUpload) return
    setUploadError('')
    setUploading(true)
    try {
      const path = await onUpload(file)
      onChange(path)
      setOpen(false)
    } catch (caught) {
      if (caught instanceof TextureUploadValidationError) {
        setUploadError(
          caught.reason === 'size'
            ? messages.editorMaterialUploadTooLarge
            : messages.editorMaterialUploadType,
        )
      } else if (caught instanceof ApiError && caught.status === 429) {
        const used = Number(caught.fields?.usedFiles)
        const limit = Number(caught.fields?.limitFiles)
        setUploadError(
          Number.isFinite(used) && Number.isFinite(limit)
            ? formatWebMessage(messages.editorMaterialUploadQuota, { used, limit })
            : messages.editorMaterialUploadFailed,
        )
      } else {
        setUploadError(messages.editorMaterialUploadFailed)
      }
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="field texture-slot" ref={rootRef}>
      <TruncatedText text={label} />
      <button
        ref={triggerRef}
        type="button"
        className={value && !mixed ? 'texture-slot-button' : 'texture-slot-button is-empty'}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={
          mixed
            ? `${label} · ${messages.editorMixedValue} · ${messages.editorTexturePick}`
            : `${label} · ${messages.editorTexturePick}`
        }
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
        {mixed ? (
          <span>{messages.editorMixedValue}</span>
        ) : value ? (
          <img src={storageUrl(value) ?? ''} alt="" className="texture-preview" draggable={false} />
        ) : (
          <span>{messages.editorTextureNone}</span>
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            className="texture-picker"
            style={menuStyle ?? undefined}
            role="listbox"
            aria-label={label}
          >
            {onUpload && (
              <div className="texture-picker-upload">
                <input
                  ref={fileRef}
                  type="file"
                  accept={TEXTURE_UPLOAD_MIME_TYPES.join(',')}
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void handleFile(file)
                  }}
                />
                <button
                  type="button"
                  className="texture-picker-upload-button"
                  disabled={uploading}
                  onClick={() => fileRef.current?.click()}
                >
                  <Upload size={12} aria-hidden="true" />
                  {uploading ? messages.editorMaterialUploading : messages.editorMaterialUpload}
                </button>
                <span className="texture-picker-upload-hint">
                  {messages.editorMaterialUploadHint}
                </span>
                {uploadError && <p className="texture-picker-upload-error">{uploadError}</p>}
              </div>
            )}
            <button
              type="button"
              role="option"
              aria-selected={!value}
              className={
                value ? 'texture-picker-item is-none' : 'texture-picker-item is-none is-active'
              }
              onClick={() => {
                onChange(null)
                setOpen(false)
              }}
            >
              {messages.editorTextureNone}
            </button>
            {options.length === 0 ? (
              <p className="texture-picker-empty">{messages.editorTextureEmpty}</p>
            ) : (
              options.map((option) => (
                <button
                  key={option.path}
                  type="button"
                  role="option"
                  aria-selected={value === option.path}
                  className={
                    value === option.path ? 'texture-picker-item is-active' : 'texture-picker-item'
                  }
                  onClick={() => {
                    onChange(option.path)
                    setOpen(false)
                  }}
                >
                  <img
                    src={storageUrl(option.path) ?? ''}
                    alt=""
                    className="texture-picker-thumb"
                    draggable={false}
                  />
                  <TruncatedText className="texture-picker-label" text={option.label} />
                </button>
              ))
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}

type MaterialPatch = (material: SceneMaterial) => Partial<SceneMaterial>
type MaterialPatchHandler = (patch: MaterialPatch, record?: boolean) => void

/** 模板参数是嵌套对象（textureTransforms），复制值而不是共享引用。 */
function cloneMaterialParams(params: PublicMaterial['params']): PublicMaterial['params'] {
  return JSON.parse(JSON.stringify(params)) as PublicMaterial['params']
}

function materialChannelLabel(
  messages: ReturnType<typeof useWebPreferences>['messages'],
  channel: TextureChannel,
): string {
  switch (channel) {
    case 'map':
      return messages.editorMaterialMap
    case 'normalMap':
      return messages.editorMaterialNormalMap
    case 'roughnessMap':
      return messages.editorMaterialRoughnessMap
    case 'aoMap':
      return messages.editorMaterialAOMap
    case 'metalnessMap':
      return messages.editorMaterialMetalnessMap
    case 'emissiveMap':
      return messages.editorMaterialEmissiveMap
    case 'alphaMap':
      return messages.editorMaterialAlphaMap
  }
}

/**
 * 材质参数表单（B4/B5）：单选与多选共用。
 * - 多选时所有值走 aggregate*，混合态显示占位；
 * - 贴图槽的 7 个通道与逐通道 UV 变换都写回 schema 的 `textureTransforms`；
 * - `onPatch` 接收“按现有材质计算补丁”的回调，保证多选时共享材质各自保留
 *   其他通道的变换，而不是用第一份材质整体覆盖。
 */
function MaterialFields({
  materials,
  textureOptions,
  onPatch,
  onUpload,
}: {
  materials: SceneMaterial[]
  textureOptions: TextureOption[]
  onPatch: MaterialPatchHandler
  onUpload?: (file: File) => Promise<string>
}) {
  const { messages } = useWebPreferences()
  const [extraTextures, setExtraTextures] = useState<TextureOption[]>([])

  const options = useMemo(() => {
    const seen = new Set(textureOptions.map((item) => item.path))
    return [
      ...textureOptions,
      ...extraTextures.filter((item) => {
        if (seen.has(item.path)) return false
        seen.add(item.path)
        return true
      }),
    ]
  }, [textureOptions, extraTextures])

  const material = materials[0]
  if (!material) return null

  const handleUpload = onUpload
    ? async (file: File) => {
        const path = await onUpload(file)
        setExtraTextures((current) =>
          current.some((item) => item.path === path)
            ? current
            : [...current, { path, label: file.name.replace(/\.[^.]+$/, '') || file.name }],
        )
        return path
      }
    : undefined

  const metalness = aggregateNumber(materials.map((item) => item.metalness))
  const roughness = aggregateNumber(materials.map((item) => item.roughness))
  const opacity = aggregateNumber(materials.map((item) => item.opacity))
  const emissiveIntensity = aggregateNumber(materials.map((item) => item.emissiveIntensity))
  const baseColor = aggregateString(materials.map((item) => item.baseColor))
  const emissive = aggregateString(materials.map((item) => item.emissive))
  const normalScaleX = aggregateNumber(materials.map((item) => item.normalScale[0]))
  const normalScaleY = aggregateNumber(materials.map((item) => item.normalScale[1]))
  const alphaTest = aggregateNumber(materials.map((item) => item.alphaTest))
  const projection = aggregateString(materials.map((item) => item.projection ?? 'uv'))
  const projectionScale = aggregateNumber(materials.map((item) => item.projectionScale ?? 1))
  const activeChannels = TEXTURE_CHANNELS.filter((channel) =>
    materials.some((item) => item[channel]),
  )
  const surfacePresets = [
    { key: 'glass', label: messages.editorMaterialSurfaceGlass },
    { key: 'clearcoat', label: messages.editorMaterialSurfaceClearcoat },
    { key: 'fabric', label: messages.editorMaterialSurfaceFabric },
    { key: 'brushed', label: messages.editorMaterialSurfaceBrushed },
  ] as const
  const physicalActive = materials.some(hasPhysicalMaterialParams)

  return (
    <>
      <div className="inspector-section material-params">
        <div className="param-grid equal-3">
          <NumberField
            label={messages.editorMaterialMetalness}
            value={metalness.value}
            mixed={metalness.mixed}
            step={0.02}
            min={0}
            max={1}
            onChange={(value) => onPatch(() => ({ metalness: value }), false)}
          />
          <NumberField
            label={messages.editorMaterialRoughness}
            value={roughness.value}
            mixed={roughness.mixed}
            step={0.02}
            min={0}
            max={1}
            onChange={(value) => onPatch(() => ({ roughness: value }), false)}
          />
          <NumberField
            label={messages.editorMaterialOpacity}
            value={opacity.value}
            mixed={opacity.mixed}
            step={0.02}
            min={0}
            max={1}
            onChange={(value) => onPatch(() => ({ opacity: value }), false)}
          />
        </div>
        <div className="param-grid equal-3">
          <label className="field">
            <TruncatedText
              text={
                baseColor.mixed
                  ? `${messages.editorMaterialBaseColor} · ${messages.editorMixedValue}`
                  : messages.editorMaterialBaseColor
              }
            />
            <input
              type="color"
              className={baseColor.mixed ? 'is-mixed' : undefined}
              value={baseColor.value ?? '#000000'}
              onChange={(event) => onPatch(() => ({ baseColor: event.target.value }), true)}
            />
          </label>
          <label className="field">
            <TruncatedText
              text={
                emissive.mixed
                  ? `${messages.editorMaterialEmissive} · ${messages.editorMixedValue}`
                  : messages.editorMaterialEmissive
              }
            />
            <input
              type="color"
              className={emissive.mixed ? 'is-mixed' : undefined}
              value={emissive.value ?? '#000000'}
              onChange={(event) => onPatch(() => ({ emissive: event.target.value }), true)}
            />
          </label>
          <NumberField
            label={messages.editorMaterialEmissiveIntensity}
            value={emissiveIntensity.value}
            mixed={emissiveIntensity.mixed}
            step={0.1}
            min={0}
            max={20}
            onChange={(value) => onPatch(() => ({ emissiveIntensity: value }), false)}
          />
        </div>

        <div className="material-subhead">{messages.editorMaterialTextures}</div>
        <div className="param-grid equal-3">
          {TEXTURE_CHANNELS.map((channel) => {
            const values = aggregateString(materials.map((item) => item[channel]))
            return (
              <TextureSlot
                key={channel}
                label={materialChannelLabel(messages, channel)}
                value={values.value}
                mixed={values.mixed}
                options={options}
                onUpload={handleUpload}
                onChange={(value) =>
                  onPatch(() => ({ [channel]: value }) as Partial<SceneMaterial>, true)
                }
              />
            )
          })}
        </div>

        {activeChannels.length > 0 && (
          <>
            <div className="material-subhead">{messages.editorMaterialTextureTransform}</div>
            {activeChannels.map((channel) => {
              const transforms = materials.map((item) => resolveTextureTransform(item, channel))
              const repeatX = aggregateNumber(transforms.map((item) => item.repeat[0]))
              const repeatY = aggregateNumber(transforms.map((item) => item.repeat[1]))
              const offsetX = aggregateNumber(transforms.map((item) => item.offset[0]))
              const offsetY = aggregateNumber(transforms.map((item) => item.offset[1]))
              const rotation = aggregateNumber(transforms.map((item) => item.rotation))

              const patchTransform = (next: TextureTransform) =>
                onPatch((target) => {
                  const transformsMap = { ...(target.textureTransforms ?? {}) }
                  transformsMap[channel] = next
                  return { textureTransforms: transformsMap }
                }, false)

              return (
                // 基础贴图默认展开；只在挂载时写入 open，用户仍可手动折叠。
                <details className="texture-transform" key={channel} open={channel === 'map'}>
                  <summary>
                    <span>{materialChannelLabel(messages, channel)}</span>
                  </summary>
                  <div className="param-grid equal-3">
                    <NumberField
                      label={`${messages.editorMaterialTextureRepeat} X`}
                      value={repeatX.value}
                      mixed={repeatX.mixed}
                      step={0.5}
                      min={0}
                      onChange={(value) =>
                        patchTransform({
                          repeat: [value, repeatY.value],
                          offset: [offsetX.value, offsetY.value],
                          rotation: rotation.value,
                        })
                      }
                    />
                    <NumberField
                      label={`${messages.editorMaterialTextureRepeat} Y`}
                      value={repeatY.value}
                      mixed={repeatY.mixed}
                      step={0.5}
                      min={0}
                      onChange={(value) =>
                        patchTransform({
                          repeat: [repeatX.value, value],
                          offset: [offsetX.value, offsetY.value],
                          rotation: rotation.value,
                        })
                      }
                    />
                    <NumberField
                      label={messages.editorMaterialTextureRotation}
                      value={rotation.value}
                      mixed={rotation.mixed}
                      step={15}
                      min={-360}
                      max={360}
                      onChange={(value) =>
                        patchTransform({
                          repeat: [repeatX.value, repeatY.value],
                          offset: [offsetX.value, offsetY.value],
                          rotation: value,
                        })
                      }
                    />
                  </div>
                  <div className="param-grid equal-3">
                    <NumberField
                      label={`${messages.editorMaterialTextureOffset} X`}
                      value={offsetX.value}
                      mixed={offsetX.mixed}
                      step={0.1}
                      min={-100}
                      max={100}
                      onChange={(value) =>
                        patchTransform({
                          repeat: [repeatX.value, repeatY.value],
                          offset: [value, offsetY.value],
                          rotation: rotation.value,
                        })
                      }
                    />
                    <NumberField
                      label={`${messages.editorMaterialTextureOffset} Y`}
                      value={offsetY.value}
                      mixed={offsetY.mixed}
                      step={0.1}
                      min={-100}
                      max={100}
                      onChange={(value) =>
                        patchTransform({
                          repeat: [repeatX.value, repeatY.value],
                          offset: [offsetX.value, value],
                          rotation: rotation.value,
                        })
                      }
                    />
                  </div>
                </details>
              )
            })}
          </>
        )}

        <div className="param-grid equal-3">
          <NumberField
            label={`${messages.editorMaterialNormalScale} X`}
            value={normalScaleX.value}
            mixed={normalScaleX.mixed}
            step={0.1}
            min={-10}
            max={10}
            onChange={(value) =>
              onPatch((target) => ({ normalScale: [value, target.normalScale[1]] }), false)
            }
          />
          <NumberField
            label={`${messages.editorMaterialNormalScale} Y`}
            value={normalScaleY.value}
            mixed={normalScaleY.mixed}
            step={0.1}
            min={-10}
            max={10}
            onChange={(value) =>
              onPatch((target) => ({ normalScale: [target.normalScale[0], value] }), false)
            }
          />
          <NumberField
            label={messages.editorMaterialAlphaTest}
            value={alphaTest.value}
            mixed={alphaTest.mixed}
            step={0.01}
            min={0}
            max={1}
            onChange={(value) => onPatch(() => ({ alphaTest: value }), false)}
          />
        </div>
        <div className="param-grid equal-3">
          <label className="field">
            <TruncatedText
              text={
                projection.mixed
                  ? `${messages.editorMaterialProjection} · ${messages.editorMixedValue}`
                  : messages.editorMaterialProjection
              }
            />
            <SelectField
              ariaLabel={messages.editorMaterialProjection}
              value={projection.mixed ? '' : (projection.value ?? 'uv')}
              options={[
                ...(projection.mixed ? [{ value: '', label: messages.editorMixedValue }] : []),
                { value: 'uv', label: messages.editorMaterialProjectionUv },
                { value: 'box', label: messages.editorMaterialProjectionBox },
                { value: 'triplanar', label: messages.editorMaterialProjectionTriplanar },
              ]}
              onChange={(value) => {
                if (!value) return
                onPatch(
                  () => ({
                    projection: value as 'uv' | 'box' | 'triplanar',
                  }),
                  true,
                )
              }}
            />
          </label>
          <NumberField
            label={messages.editorMaterialProjectionScale}
            value={projectionScale.value}
            mixed={projectionScale.mixed}
            step={0.05}
            min={0.01}
            max={100}
            onChange={(value) => onPatch(() => ({ projectionScale: value }), false)}
          />
        </div>
        <small className="field-hint">{messages.editorMaterialProjectionHint}</small>

        {/* M4-1：表面预设 + MeshPhysicalMaterial 白名单参数。 */}
        <div className="material-subhead">{messages.editorMaterialSurface}</div>
        <div className="material-surface-presets">
          {surfacePresets.map((preset) => (
            <button
              key={preset.key}
              type="button"
              className="material-surface-preset"
              title={preset.label}
              onClick={() =>
                onPatch(
                  (target) =>
                    applyMaterialSurfacePreset(target, preset.key) as Partial<SceneMaterial>,
                  true,
                )
              }
            >
              {preset.label}
            </button>
          ))}
        </div>

        <details className="texture-transform" open={physicalActive}>
          <summary>
            <span>{messages.editorMaterialPhysical}</span>
          </summary>
          <div className="param-grid equal-3">
            <NumberField
              label={messages.editorMaterialClearcoat}
              value={aggregateNumber(materials.map((item) => item.clearcoat ?? 0)).value}
              step={0.02}
              min={0}
              max={1}
              onChange={(value) => onPatch(() => ({ clearcoat: value }), false)}
            />
            <NumberField
              label={messages.editorMaterialClearcoatRoughness}
              value={aggregateNumber(materials.map((item) => item.clearcoatRoughness ?? 0)).value}
              step={0.02}
              min={0}
              max={1}
              onChange={(value) => onPatch(() => ({ clearcoatRoughness: value }), false)}
            />
            <NumberField
              label={messages.editorMaterialTransmission}
              value={aggregateNumber(materials.map((item) => item.transmission ?? 0)).value}
              step={0.02}
              min={0}
              max={1}
              onChange={(value) => onPatch(() => ({ transmission: value }), false)}
            />
          </div>
          <div className="param-grid equal-3">
            <NumberField
              label={messages.editorMaterialThickness}
              value={aggregateNumber(materials.map((item) => item.thickness ?? 0)).value}
              step={0.05}
              min={0}
              max={10}
              onChange={(value) => onPatch(() => ({ thickness: value }), false)}
            />
            <NumberField
              label={messages.editorMaterialIor}
              value={aggregateNumber(materials.map((item) => item.ior ?? 1.5)).value}
              step={0.01}
              min={1}
              max={2.333}
              onChange={(value) => onPatch(() => ({ ior: value }), false)}
            />
            <label className="field">
              <TruncatedText text={messages.editorMaterialSheenColor} />
              <input
                type="color"
                value={
                  aggregateString(materials.map((item) => item.sheenColor ?? '#ffffff')).value ??
                  '#ffffff'
                }
                onChange={(event) => onPatch(() => ({ sheenColor: event.target.value }), true)}
              />
            </label>
          </div>
          <div className="param-grid equal-3">
            <NumberField
              label={messages.editorMaterialSheen}
              value={aggregateNumber(materials.map((item) => item.sheen ?? 0)).value}
              step={0.02}
              min={0}
              max={1}
              onChange={(value) => onPatch(() => ({ sheen: value }), false)}
            />
            <NumberField
              label={messages.editorMaterialSheenRoughness}
              value={aggregateNumber(materials.map((item) => item.sheenRoughness ?? 0.5)).value}
              step={0.02}
              min={0}
              max={1}
              onChange={(value) => onPatch(() => ({ sheenRoughness: value }), false)}
            />
            <NumberField
              label={messages.editorMaterialIridescence}
              value={aggregateNumber(materials.map((item) => item.iridescence ?? 0)).value}
              step={0.02}
              min={0}
              max={1}
              onChange={(value) => onPatch(() => ({ iridescence: value }), false)}
            />
          </div>
          <div className="param-grid equal-3">
            <NumberField
              label={messages.editorMaterialAnisotropy}
              value={aggregateNumber(materials.map((item) => item.anisotropy ?? 0)).value}
              step={0.02}
              min={0}
              max={1}
              onChange={(value) => onPatch(() => ({ anisotropy: value }), false)}
            />
            <NumberField
              label={messages.editorMaterialAnisotropyRotation}
              value={aggregateNumber(materials.map((item) => item.anisotropyRotation ?? 0)).value}
              step={5}
              min={-180}
              max={180}
              onChange={(value) => onPatch(() => ({ anisotropyRotation: value }), false)}
            />
          </div>
          <small className="field-hint">{messages.editorMaterialPhysicalHint}</small>
        </details>
      </div>
    </>
  )
}

/** 渲染面单独成行，放在投影/接收阴影与平面着色之后；环境反射强度并入同一行右侧。 */
function MaterialSideField({
  materials,
  onPatch,
  envIntensity,
}: {
  materials: SceneMaterial[]
  onPatch: MaterialPatchHandler
  envIntensity?: ReactNode
}) {
  const { messages } = useWebPreferences()
  if (materials.length === 0) return null
  const side = aggregateString(materials.map((item) => item.side))

  return (
    <div className={`param-grid equal-3 material-side-row${envIntensity ? ' has-env' : ''}`}>
      <label className="field">
        <TruncatedText
          text={
            side.mixed
              ? `${messages.editorMaterialSide} · ${messages.editorMixedValue}`
              : messages.editorMaterialSide
          }
        />
        <SelectField
          ariaLabel={messages.editorMaterialSide}
          value={side.mixed ? '' : (side.value ?? 'double')}
          options={[
            ...(side.mixed ? [{ value: '', label: messages.editorMixedValue }] : []),
            { value: 'front', label: messages.editorMaterialSideFront },
            { value: 'back', label: messages.editorMaterialSideBack },
            { value: 'double', label: messages.editorMaterialSideDouble },
          ]}
          onChange={(value) => {
            if (!value) return
            onPatch(() => ({ side: value as MaterialSide }), true)
          }}
        />
      </label>
      {envIntensity}
    </div>
  )
}

/** 平面着色是材质开关，但按产品要求与阴影开关并排展示。 */
function FlatShadingField({
  materials,
  onPatch,
}: {
  materials: SceneMaterial[]
  onPatch: MaterialPatchHandler
}) {
  const { messages } = useWebPreferences()
  const flatShading = aggregateBoolean(materials.map((item) => item.flatShading))

  return (
    <TriStateCheck
      label={messages.editorMaterialFlatShading}
      checked={flatShading.value}
      mixed={flatShading.mixed}
      onChange={(value) => onPatch(() => ({ flatShading: value }), true)}
    />
  )
}

function createModifierId(): string {
  return `mod_${Math.random().toString(36).slice(2, 10)}`
}

/**
 * 添加布尔/裁剪边前检查循环：从候选操作数沿已有操作数边是否能回到目标节点。
 * Schema 也会拒绝，这里提前过滤，避免用户保存时才看到 400。
 */
function wouldCreateModifierCycle(scene: Scene, nodeId: string, operandNodeId: string): boolean {
  if (operandNodeId === nodeId) return true
  const byId = new Map(scene.nodes.map((node) => [node.id, node]))
  const stack = [operandNodeId]
  const seen = new Set<string>()
  while (stack.length > 0) {
    const current = stack.pop()!
    if (current === nodeId) return true
    if (seen.has(current)) continue
    seen.add(current)
    const node = byId.get(current)
    if (!node || node.type !== 'mesh') continue
    for (const modifier of (node as unknown as MeshSceneNodeV3).modifiers ?? []) {
      if (modifier.type === 'boolean' || modifier.type === 'clip') {
        stack.push(modifier.operandNodeId)
      }
    }
  }
  return false
}

/** 派生几何 group 数量：材质槽只按 group 分配，不保存 start/count。 */
function geometryGroupCount(node: MeshSceneNodeV3): number {
  if (isModelGeometry(node.geometry)) return 0
  try {
    const geometry = createThreeGeometry(node.geometry as EditableGeometry)
    const count = Math.max(1, geometry.groups.length)
    geometry.dispose()
    return Math.min(count, MODIFIER_LIMITS.geometryGroups)
  } catch {
    return 0
  }
}

function ModifierPanel({
  node,
  scene,
  displayFactor,
  displayUnit,
}: {
  node: MeshSceneNodeV3
  scene: Scene
  displayFactor: number
  displayUnit: string
}) {
  const { messages } = useWebPreferences()
  const patchNode = useEditorStore((state) => state.patchNode)
  const modifiers = node.modifiers ?? []
  const meshNodes = useMemo(
    () =>
      scene.nodes.filter(
        (item): item is Extract<SceneNode, { type: 'mesh' }> =>
          item.type === 'mesh' && item.id !== node.id,
      ),
    [scene.nodes, node.id],
  )

  const update = (next: Modifier[]) => {
    patchNode(node.id, { modifiers: next.length > 0 ? next : undefined })
  }
  const updateModifier = (id: string, patch: Partial<Modifier>) => {
    update(
      modifiers.map((modifier) =>
        modifier.id === id ? ({ ...modifier, ...patch } as Modifier) : modifier,
      ),
    )
  }
  const moveModifier = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= modifiers.length) return
    const next = [...modifiers]
    const [item] = next.splice(index, 1)
    if (!item) return
    next.splice(target, 0, item)
    update(next)
  }
  const addBoolean = () => {
    const operand = meshNodes.find(
      (candidate) => !wouldCreateModifierCycle(scene, node.id, candidate.id),
    )
    if (!operand || modifiers.length >= MODIFIER_LIMITS.perMesh) return
    update([
      ...modifiers,
      {
        id: createModifierId(),
        type: 'boolean',
        enabled: true,
        operation: 'difference',
        operandNodeId: operand.id,
      } satisfies BooleanModifier,
    ])
  }
  const addClip = () => {
    const operand = meshNodes.find(
      (candidate) => !wouldCreateModifierCycle(scene, node.id, candidate.id),
    )
    if (
      !operand ||
      modifiers.length >= MODIFIER_LIMITS.perMesh ||
      modifiers.filter((modifier) => modifier.type === 'clip').length >= MODIFIER_LIMITS.clipPerMesh
    ) {
      return
    }
    update([
      ...modifiers,
      {
        id: createModifierId(),
        type: 'clip',
        enabled: true,
        keep: 'inside',
        operandNodeId: operand.id,
      } satisfies ClipModifier,
    ])
  }
  const addBevel = () => {
    if (modifiers.length >= MODIFIER_LIMITS.perMesh) return
    update([
      ...modifiers,
      {
        id: createModifierId(),
        type: 'bevel',
        enabled: true,
        amount: 0.002,
        segments: 2,
        angleLimit: 30,
        clampOverlap: true,
      },
    ])
  }
  const addSimpleModifier = (
    modifier:
      | {
          type: 'mirror'
          axis: 'x'
          merge: true
          mergeThreshold: 0.001
        }
      | {
          type: 'array'
          count: 2
          offset: [number, number, number]
          relative: false
        }
      | { type: 'solidify'; thickness: number; offset: number }
      | { type: 'subdivision'; levels: 1; mode: 'smooth' },
  ) => {
    if (modifiers.length >= MODIFIER_LIMITS.perMesh) return
    update([...modifiers, { id: createModifierId(), enabled: true, ...modifier } as Modifier])
  }

  const booleanCount = modifiers.filter((modifier) => modifier.type === 'boolean').length
  const clipCount = modifiers.filter((modifier) => modifier.type === 'clip').length

  return (
    <InspectorBlock title={messages.editorModifiers} hint={messages.editorModifierBakedHint}>
      <div className="modifier-add-grid">
        <button
          type="button"
          className="button button-ghost button-sm"
          disabled={
            meshNodes.length === 0 ||
            modifiers.length >= MODIFIER_LIMITS.perMesh ||
            booleanCount >= MODIFIER_LIMITS.booleanPerMesh
          }
          onClick={addBoolean}
        >
          <Plus size={12} aria-hidden="true" />
          {messages.editorModifierAddBoolean}
        </button>
        <button
          type="button"
          className="button button-ghost button-sm"
          disabled={
            meshNodes.length === 0 ||
            modifiers.length >= MODIFIER_LIMITS.perMesh ||
            clipCount >= MODIFIER_LIMITS.clipPerMesh
          }
          onClick={addClip}
        >
          <Plus size={12} aria-hidden="true" />
          {messages.editorModifierAddClip}
        </button>
        <button
          type="button"
          className="button button-ghost button-sm"
          disabled={modifiers.length >= MODIFIER_LIMITS.perMesh}
          onClick={addBevel}
        >
          <Plus size={12} aria-hidden="true" />
          {messages.editorModifierAddBevel}
        </button>
        <button
          type="button"
          className="button button-ghost button-sm"
          disabled={modifiers.length >= MODIFIER_LIMITS.perMesh}
          onClick={() =>
            addSimpleModifier({ type: 'mirror', axis: 'x', merge: true, mergeThreshold: 0.001 })
          }
        >
          <Plus size={12} aria-hidden="true" />
          {messages.editorModifierAddMirror}
        </button>
        <button
          type="button"
          className="button button-ghost button-sm"
          disabled={modifiers.length >= MODIFIER_LIMITS.perMesh}
          onClick={() =>
            addSimpleModifier({ type: 'array', count: 2, offset: [0, 0, 0.5], relative: false })
          }
        >
          <Plus size={12} aria-hidden="true" />
          {messages.editorModifierAddArray}
        </button>
        <button
          type="button"
          className="button button-ghost button-sm"
          disabled={modifiers.length >= MODIFIER_LIMITS.perMesh}
          onClick={() => addSimpleModifier({ type: 'solidify', thickness: 0.02, offset: 0 })}
        >
          <Plus size={12} aria-hidden="true" />
          {messages.editorModifierAddSolidify}
        </button>
        <button
          type="button"
          className="button button-ghost button-sm"
          disabled={modifiers.length >= MODIFIER_LIMITS.perMesh}
          onClick={() => addSimpleModifier({ type: 'subdivision', levels: 1, mode: 'smooth' })}
        >
          <Plus size={12} aria-hidden="true" />
          {messages.editorModifierAddSubdivision}
        </button>
      </div>

      {modifiers.length === 0 && (
        <small className="field-hint">{messages.editorModifierEmpty}</small>
      )}

      {modifiers.map((modifier, index) => {
        const operandNodeId =
          modifier.type === 'boolean' || modifier.type === 'clip' ? modifier.operandNodeId : null
        const operandMissing =
          operandNodeId !== null && !meshNodes.some((candidate) => candidate.id === operandNodeId)
        const operandOptions = buildOperandOptions(
          scene,
          meshNodes.filter(
            (candidate) =>
              candidate.id === operandNodeId ||
              !wouldCreateModifierCycle(scene, node.id, candidate.id),
          ),
        )
        if (operandNodeId !== null && operandMissing) {
          operandOptions.unshift({
            value: operandNodeId,
            label: messages.editorModifierOperandMissing,
          })
        }
        const priorTopology = modifiers
          .slice(0, index)
          .some((item) => (item.type === 'boolean' || item.type === 'clip') && item.enabled)
        const bevelSupported =
          node.geometry.kind === 'primitive' && node.geometry.shape === 'box' && !priorTopology

        return (
          <div className="modifier-card" key={modifier.id}>
            <div className="modifier-head">
              <div className="modifier-title">
                <strong>
                  {modifier.type === 'boolean'
                    ? messages.editorModifierBoolean
                    : modifier.type === 'clip'
                      ? messages.editorModifierClip
                      : modifier.type === 'bevel'
                        ? messages.editorModifierBevel
                        : modifier.type === 'mirror'
                          ? messages.editorModifierMirror
                          : modifier.type === 'array'
                            ? messages.editorModifierArray
                            : modifier.type === 'solidify'
                              ? messages.editorModifierSolidify
                              : messages.editorModifierSubdivision}
                </strong>
                {modifier.type === 'clip' && <FieldHelp text={messages.editorModifierClipHint} />}
              </div>
              <div className="inspector-actions">
                <button
                  type="button"
                  className="icon-button tiny"
                  title={messages.editorMoveUp}
                  aria-label={messages.editorMoveUp}
                  disabled={index === 0}
                  onClick={() => moveModifier(index, -1)}
                >
                  <ArrowUp size={12} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button tiny"
                  title={messages.editorMoveDown}
                  aria-label={messages.editorMoveDown}
                  disabled={index === modifiers.length - 1}
                  onClick={() => moveModifier(index, 1)}
                >
                  <ArrowDown size={12} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button tiny danger"
                  title={messages.delete}
                  aria-label={messages.delete}
                  onClick={() => update(modifiers.filter((item) => item.id !== modifier.id))}
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              </div>
            </div>

            <TriStateCheck
              label={messages.editorModifierEnabled}
              checked={modifier.enabled}
              onChange={(value) => updateModifier(modifier.id, { enabled: value })}
            />

            {modifier.type === 'boolean' ? (
              <>
                <label className="field inline">
                  <TruncatedText text={messages.editorModifierOperation} />
                  <SelectField
                    ariaLabel={messages.editorModifierOperation}
                    value={modifier.operation}
                    options={[
                      { value: 'difference', label: messages.editorModifierDifference },
                      { value: 'union', label: messages.editorModifierUnion },
                      { value: 'intersect', label: messages.editorModifierIntersect },
                    ]}
                    onChange={(value) =>
                      updateModifier(modifier.id, {
                        operation: value as BooleanModifier['operation'],
                      })
                    }
                  />
                </label>
                <label className="field inline">
                  <TruncatedText text={messages.editorModifierOperand} />
                  <SelectField
                    ariaLabel={messages.editorModifierOperand}
                    value={modifier.operandNodeId}
                    options={operandOptions}
                    onChange={(value) => updateModifier(modifier.id, { operandNodeId: value })}
                  />
                </label>
                {operandMissing && (
                  <p className="alert alert-error">{messages.editorModifierOperandMissing}</p>
                )}
              </>
            ) : modifier.type === 'clip' ? (
              <>
                <label className="field inline modifier-field-row">
                  <TruncatedText text={messages.editorModifierMode} />
                  <SelectField
                    ariaLabel={messages.editorModifierMode}
                    value={modifier.keep}
                    options={[
                      { value: 'inside', label: messages.editorModifierClipKeepInside },
                      { value: 'outside', label: messages.editorModifierClipKeepOutside },
                    ]}
                    onChange={(value) =>
                      updateModifier(modifier.id, { keep: value as ClipModifier['keep'] })
                    }
                  />
                </label>
                <label className="field inline modifier-field-row">
                  <TruncatedText text={messages.editorModifierOperand} />
                  <SelectField
                    ariaLabel={messages.editorModifierOperand}
                    value={modifier.operandNodeId}
                    options={operandOptions}
                    onChange={(value) => updateModifier(modifier.id, { operandNodeId: value })}
                  />
                </label>
                {operandMissing && (
                  <p className="alert alert-error">{messages.editorModifierOperandMissing}</p>
                )}
              </>
            ) : modifier.type === 'bevel' ? (
              <>
                <div className="param-grid equal-3">
                  <NumberField
                    label={`${messages.editorModifierAmount} (${displayUnit})`}
                    value={roundLength(modifier.amount * displayFactor)}
                    step={0.001 * displayFactor}
                    min={0.0001 * displayFactor}
                    max={1 * displayFactor}
                    onChange={(value) =>
                      updateModifier(modifier.id, {
                        amount: Math.max(0.0001, roundLength(value / displayFactor)),
                      })
                    }
                  />
                  <NumberField
                    label={messages.editorModifierSegments}
                    value={modifier.segments}
                    integer
                    step={1}
                    min={1}
                    max={16}
                    onChange={(value) =>
                      updateModifier(modifier.id, { segments: Math.round(value) })
                    }
                  />
                  <NumberField
                    label={`${messages.editorModifierAngleLimit}°`}
                    value={modifier.angleLimit}
                    step={1}
                    min={0}
                    max={180}
                    onChange={(value) => updateModifier(modifier.id, { angleLimit: value })}
                  />
                </div>
                <TriStateCheck
                  label={messages.editorModifierClamp}
                  checked={modifier.clampOverlap}
                  onChange={(value) => updateModifier(modifier.id, { clampOverlap: value })}
                />
                {!bevelSupported && (
                  <small className="field-hint">{messages.editorModifierUnsupported}</small>
                )}
              </>
            ) : modifier.type === 'mirror' ? (
              <>
                <label className="field inline">
                  <TruncatedText text={messages.editorModifierAxis} />
                  <SelectField
                    ariaLabel={messages.editorModifierAxis}
                    value={modifier.axis}
                    options={[
                      { value: 'x', label: 'X' },
                      { value: 'y', label: 'Y' },
                      { value: 'z', label: 'Z' },
                    ]}
                    onChange={(value) =>
                      updateModifier(modifier.id, { axis: value as 'x' | 'y' | 'z' })
                    }
                  />
                </label>
                <TriStateCheck
                  label={messages.editorModifierMerge}
                  checked={modifier.merge}
                  onChange={(value) => updateModifier(modifier.id, { merge: value })}
                />
                <NumberField
                  label={`${messages.editorModifierMergeThreshold} (${displayUnit})`}
                  value={roundLength(modifier.mergeThreshold * displayFactor)}
                  step={0.0005 * displayFactor}
                  min={0}
                  max={0.1 * displayFactor}
                  onChange={(value) =>
                    updateModifier(modifier.id, {
                      mergeThreshold: Math.max(0, roundLength(value / displayFactor)),
                    })
                  }
                />
              </>
            ) : modifier.type === 'array' ? (
              <>
                <div className="param-grid equal-3">
                  <NumberField
                    label={messages.editorModifierCount}
                    value={modifier.count}
                    integer
                    step={1}
                    min={2}
                    max={50}
                    onChange={(value) => updateModifier(modifier.id, { count: Math.round(value) })}
                  />
                </div>
                {/* 偏移 X/Y/Z 复用变换面板的 VectorField，轴标签配色与位置/旋转一致。 */}
                <VectorField
                  layout="rows"
                  label={messages.editorModifierOffset}
                  value={
                    modifier.offset.map((item) => roundLength(item * displayFactor)) as [
                      number,
                      number,
                      number,
                    ]
                  }
                  step={0.01 * displayFactor}
                  onChange={(next) =>
                    updateModifier(modifier.id, {
                      offset: next.map((value) => roundLength(value / displayFactor)) as [
                        number,
                        number,
                        number,
                      ],
                    })
                  }
                />
                <TriStateCheck
                  label={messages.editorModifierRelative}
                  checked={modifier.relative}
                  onChange={(value) => updateModifier(modifier.id, { relative: value })}
                />
              </>
            ) : modifier.type === 'solidify' ? (
              <div className="param-grid equal-2">
                <NumberField
                  label={`${messages.editorModifierThickness} (${displayUnit})`}
                  value={roundLength(modifier.thickness * displayFactor)}
                  step={0.001 * displayFactor}
                  min={0.0001 * displayFactor}
                  max={1 * displayFactor}
                  onChange={(value) =>
                    updateModifier(modifier.id, {
                      thickness: Math.max(0.0001, roundLength(value / displayFactor)),
                    })
                  }
                />
                <NumberField
                  label={messages.editorModifierOffsetDirection}
                  value={modifier.offset}
                  step={0.1}
                  min={-1}
                  max={1}
                  onChange={(value) => updateModifier(modifier.id, { offset: value })}
                />
              </div>
            ) : (
              <div className="param-grid equal-2">
                <NumberField
                  label={messages.editorModifierLevels}
                  value={modifier.levels}
                  integer
                  step={1}
                  min={1}
                  max={3}
                  onChange={(value) => updateModifier(modifier.id, { levels: Math.round(value) })}
                />
                <label className="field inline">
                  <TruncatedText text={messages.editorModifierMode} />
                  <SelectField
                    ariaLabel={messages.editorModifierMode}
                    value={modifier.mode}
                    options={[
                      { value: 'simple', label: messages.editorModifierModeSimple },
                      { value: 'smooth', label: messages.editorModifierModeSmooth },
                    ]}
                    onChange={(value) =>
                      updateModifier(modifier.id, { mode: value as 'simple' | 'smooth' })
                    }
                  />
                </label>
              </div>
            )}
          </div>
        )
      })}
      {modifiers.length >= MODIFIER_LIMITS.perMesh && (
        <small className="field-hint">
          {formatWebMessage(messages.editorModifierLimit, {
            limit: MODIFIER_LIMITS.perMesh,
          })}
        </small>
      )}
    </InspectorBlock>
  )
}

function MeshEditPanel({
  node,
  scene,
  displayFactor,
  materialOptions,
}: {
  node: MeshSceneNodeV3
  scene: Scene
  displayFactor: number
  materialOptions: SelectOption[]
}) {
  const { messages } = useWebPreferences()
  const nodeId = useMeshEditStore((state) => state.nodeId)
  const mode = useMeshEditStore((state) => state.mode)
  const selected = useMeshEditStore((state) => state.selected)
  const mesh = useMeshEditStore((state) => state.mesh)
  const topology = useMeshEditStore((state) => state.topology)
  const status = useMeshEditStore((state) => state.status)
  const boxSelect = useMeshEditStore((state) => state.boxSelect)
  const enter = useMeshEditStore((state) => state.enter)
  const exit = useMeshEditStore((state) => state.exit)
  const setMesh = useMeshEditStore((state) => state.setMesh)
  const setMode = useMeshEditStore((state) => state.setMode)
  const selectMany = useMeshEditStore((state) => state.selectMany)
  const clear = useMeshEditStore((state) => state.clear)
  const setStatus = useMeshEditStore((state) => state.setStatus)
  const setBoxSelect = useMeshEditStore((state) => state.setBoxSelect)
  const selectLoop = useMeshEditStore((state) => state.selectLoop)
  const addNodes = useEditorStore((state) => state.addNodes)
  const proportional = useEditorStore((state) => state.proportional)
  const proportionalRadius = useEditorStore((state) => state.proportionalRadius)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [move, setMove] = useState<[number, number, number]>([0, 0, 0])
  const [rotate, setRotate] = useState<[number, number, number]>([0, 0, 0])
  const [scale, setScale] = useState(1)
  const [rotateAxis, setRotateAxis] = useState<'x' | 'y' | 'z'>('y')
  const [extrude, setExtrude] = useState(0.1)
  const [inset, setInset] = useState(0.02)
  const [bevel, setBevel] = useState(0.002)
  const [bevelSegments, setBevelSegments] = useState(1)
  const [mergeTolerance, setMergeTolerance] = useState(0.0001)
  const [mergeAcrossUv, setMergeAcrossUv] = useState(false)
  const [subdivideLevels, setSubdivideLevels] = useState(1)
  const [subdivideSmooth, setSubdivideSmooth] = useState(true)
  const [faceMaterial, setFaceMaterial] = useState('')

  const editing = nodeId === node.id
  const customGeometry = node.geometry as unknown as {
    kind?: string
    indices?: number[]
  }
  const isCustom = isCustomGeometry(customGeometry)
  const triangleCount = isCustom ? (customGeometry.indices?.length ?? 0) / 3 : 0

  useEffect(() => {
    if (!editing) return
    if (!isCustom) {
      exit()
      return
    }
    setMesh(editableMeshFromNode(node))
  }, [editing, exit, isCustom, node, setMesh])

  const faceCount = mesh ? editableMeshTriangleCount(mesh) : 0
  const elementCount = mesh && topology ? meshElementCount(mesh, topology, mode) : 0
  const selectedFaces = useMemo(() => {
    if (!mesh || mode !== 'face') return []
    return [...selected].filter((face) => face >= 0 && face < faceCount)
  }, [mesh, mode, selected, faceCount])

  const beginEdit = () => {
    setError('')
    try {
      const next = editableMeshFromNode(node)
      if (editableMeshTriangleCount(next) > 20000) {
        setError(messages.editorMeshEditOverLimit)
        return
      }
      enter(node.id, next)
    } catch {
      setError(messages.editorMeshEditOverLimit)
    }
  }

  const convert = async () => {
    setBusy(true)
    setError('')
    try {
      const next = await convertNodeToEditable(node, scene)
      enter(node.id, next)
    } catch {
      setError(messages.editorMeshEditOverLimit)
    } finally {
      setBusy(false)
    }
  }

  const commit = (
    next: NonNullable<typeof mesh>,
    label: string,
    options: { materialSlots?: string[] } = {},
  ) => {
    writeEditableMeshToNode(node, next, { ...options, label })
    setMesh(next)
  }

  const selection = () => {
    if (!mesh || !topology || selected.size === 0) return null
    return selectionVertices(mesh, mode, selected, (edgeIndex) => {
      const edge = topology.edges[edgeIndex]
      return edge ? ([edge.a, edge.b] as const) : null
    })
  }

  const applyMatrix = (matrix: THREE.Matrix4, label: string) => {
    if (!mesh) return
    const target = selection()
    if (!target) {
      setStatus(messages.editorMeshEditNoSelection)
      return
    }
    const next = transformEditableVertices(
      mesh,
      target.vertices,
      {
        apply: (position: [number, number, number]) =>
          new THREE.Vector3(position[0], position[1], position[2])
            .applyMatrix4(matrix)
            .toArray() as [number, number, number],
      },
      proportional ? { radius: proportionalRadius } : undefined,
    )
    commit(next, label)
  }

  const runExtrude = () => {
    if (!mesh) return
    if (selectedFaces.length === 0) {
      setStatus(messages.editorMeshEditNoSelection)
      return
    }
    commit(extrudeEditableFaces(mesh, selectedFaces, extrude), 'editorMeshEditExtrude')
  }
  const runInset = () => {
    if (!mesh) return
    if (selectedFaces.length === 0) {
      setStatus(messages.editorMeshEditNoSelection)
      return
    }
    commit(insetEditableFaces(mesh, selectedFaces, inset), 'editorMeshEditInset')
  }
  const runBevel = () => {
    if (!mesh || mode !== 'edge' || selected.size === 0) {
      setStatus(messages.editorMeshEditNoSelection)
      return
    }
    const result = bevelEditableEdges(mesh, selected, bevel, bevelSegments)
    commit(result.mesh, 'editorMeshEditBevel')
    if (result.skippedEdges.length > 0) {
      setStatus(
        formatWebMessage(messages.editorMeshEditEdgeSkipped, {
          count: result.skippedEdges.length,
        }),
      )
    }
  }
  const runMerge = () => {
    if (!mesh) return
    commit(mergeEditableVertices(mesh, mergeTolerance, mergeAcrossUv), 'editorMeshEditMerge')
    setStatus(messages.editorMeshEditMerge)
  }
  const runSubdivide = () => {
    if (!mesh) return
    if (selectedFaces.length === 0) {
      setStatus(messages.editorMeshEditNoSelection)
      return
    }
    commit(
      subdivideEditableFaces(mesh, selectedFaces, subdivideLevels, subdivideSmooth),
      'editorMeshEditSubdivide',
    )
  }
  const runSeparate = () => {
    if (!mesh) return
    if (selectedFaces.length === 0) {
      setStatus(messages.editorMeshEditNoSelection)
      return
    }
    const { kept, separated } = separateEditableFaces(mesh, selectedFaces)
    commit(kept, 'editorMeshEditSeparate', {
      materialSlots: node.materialSlots ? [...node.materialSlots] : undefined,
    })
    const id = createSceneId('n')
    const separatedNode = {
      ...node,
      id,
      name: `${node.name} · ${messages.editorMeshEditSeparate}`,
      geometry: customGeometryFromEditableMesh(separated, { kind: 'primitive', label: 'edited' }),
      faceSlots:
        node.materialSlots && separated.faceSlots ? Array.from(separated.faceSlots) : undefined,
    } as unknown as SceneNode
    addNodes([separatedNode], { select: id })
    exit()
  }

  const assignFaceMaterial = () => {
    if (!mesh || mode !== 'face' || selectedFaces.length === 0) {
      setStatus(messages.editorMeshEditNoSelection)
      return
    }
    const targetMaterial = faceMaterial || materialOptions[0]?.value
    if (!targetMaterial) return
    const slots = [...(node.materialSlots ?? [])]
    let slot = slots.indexOf(targetMaterial)
    if (slot < 0) {
      if (slots.length >= MODIFIER_LIMITS.materialSlots) return
      slots.push(targetMaterial)
      slot = slots.length - 1
    }
    const faceSlots = mesh.faceSlots ? Uint16Array.from(mesh.faceSlots) : new Uint16Array(faceCount)
    for (const face of selectedFaces) faceSlots[face] = slot
    const next = { ...mesh, faceSlots }
    commit(next, 'editorMeshEditFaceMaterial', { materialSlots: slots })
  }

  const counts = useMemo(() => {
    const result = new Map<number, number>()
    if (!mesh?.faceSlots) return result
    for (const slot of mesh.faceSlots) result.set(slot, (result.get(slot) ?? 0) + 1)
    return result
  }, [mesh])

  const editToggleLabel = editing ? messages.editorMeshEditExit : messages.editorMeshEditEnter

  return (
    <InspectorBlock
      title={messages.editorMeshEdit}
      hint={messages.editorMeshEditSelectHint}
      action={
        <button
          type="button"
          role="switch"
          aria-checked={editing}
          aria-label={editToggleLabel}
          title={editToggleLabel}
          className="snap-switch"
          disabled={busy}
          onClick={() => {
            if (editing) {
              setError('')
              exit()
            } else if (isCustom) {
              beginEdit()
            } else {
              void convert()
            }
          }}
        >
          <span className="snap-switch-knob" aria-hidden="true" />
        </button>
      }
    >
      {!isCustom ? (
        <>
          <p className="field-hint">{messages.editorMeshEditCustomOnly}</p>
          <button
            type="button"
            className="button button-ghost button-sm"
            disabled={busy}
            onClick={() => void convert()}
          >
            {messages.editorMeshEditConvert}
          </button>
          <small className="field-hint">{messages.editorMeshEditConvertHint}</small>
        </>
      ) : !editing ? (
        <>
          <p className="field-hint">
            {messages.editorMeshEditTriangles}: {Math.round(triangleCount)}
          </p>
        </>
      ) : (
        <>
          <div className="mesh-edit-modes" role="group" aria-label={messages.editorMeshEdit}>
            {(['vertex', 'edge', 'face'] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={`button button-ghost button-sm${mode === value ? ' is-active' : ''}`}
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
              >
                {value === 'vertex'
                  ? messages.editorMeshEditVertex
                  : value === 'edge'
                    ? messages.editorMeshEditEdge
                    : messages.editorMeshEditFace}
              </button>
            ))}
          </div>

          <div className="mesh-edit-tools">
            <button
              type="button"
              className="button button-ghost button-sm"
              onClick={() =>
                selectMany(
                  Array.from({ length: elementCount }, (_, i) => i),
                  'replace',
                )
              }
            >
              {messages.editorMeshEditSelectAll}
            </button>
            <button
              type="button"
              className="button button-ghost button-sm"
              onClick={() =>
                selectMany(
                  Array.from({ length: elementCount }, (_, i) => i).filter((i) => !selected.has(i)),
                  'replace',
                )
              }
            >
              {messages.editorMeshEditInvert}
            </button>
            <button type="button" className="button button-ghost button-sm" onClick={clear}>
              {messages.editorMeshEditClear}
            </button>
            <button
              type="button"
              className={`button button-ghost button-sm${boxSelect ? ' is-active' : ''}`}
              aria-pressed={boxSelect}
              onClick={() => setBoxSelect(!boxSelect)}
            >
              {messages.editorMeshEditBoxSelect}
            </button>
            {mode === 'edge' && (
              <button
                type="button"
                className="button button-ghost button-sm mesh-edit-tool-wide"
                disabled={selected.size === 0}
                onClick={() => selectLoop()}
              >
                {messages.editorMeshEditLoop}
              </button>
            )}
          </div>

          <small className="field-hint mesh-edit-summary">
            {formatWebMessage(messages.editorMeshEditSelected, {
              count: selected.size,
              kind:
                mode === 'vertex'
                  ? messages.editorMeshEditVertex
                  : mode === 'edge'
                    ? messages.editorMeshEditEdge
                    : messages.editorMeshEditFace,
            })}
            {' · '}
            {messages.editorMeshEditTriangles}: {faceCount}
          </small>
          {boxSelect && <small className="field-hint">{messages.editorMeshEditBoxHint}</small>}
          {status && <p className="field-hint">{status}</p>}

          <div className="mesh-edit-section">
            <div className="mesh-edit-section-title">{messages.editorTransform}</div>
            <div className="param-grid">
              {(['x', 'y', 'z'] as const).map((axis, index) => (
                <NumberField
                  key={`move-${axis}`}
                  label={`${messages.editorMeshEditMove} ${axis.toUpperCase()} (${displayFactor === 1 ? 'm' : 'mm'})`}
                  value={roundLength(move[index]! * displayFactor)}
                  step={0.01 * displayFactor}
                  onChange={(value) => {
                    const next = [...move] as [number, number, number]
                    next[index] = roundLength(value / displayFactor)
                    setMove(next)
                  }}
                />
              ))}
            </div>
            <div className="mesh-edit-actions">
              <button
                type="button"
                className="button button-ghost button-sm"
                disabled={selected.size === 0}
                onClick={() => {
                  applyMatrix(translationMatrix(move), 'editorMeshEditMove')
                  setMove([0, 0, 0])
                }}
              >
                {messages.editorMeshEditApply} {messages.editorMeshEditMove}
              </button>
              {mode === 'face' && (
                <button
                  type="button"
                  className="button button-ghost button-sm"
                  disabled={selectedFaces.length === 0}
                  onClick={() => {
                    if (!mesh) return
                    const normal: [number, number, number] = [0, 0, 0]
                    for (const face of selectedFaces) {
                      const a = mesh.indices[face * 3]!
                      const b = mesh.indices[face * 3 + 1]!
                      const c = mesh.indices[face * 3 + 2]!
                      const ab = [0, 1, 2].map(
                        (axis) => mesh.positions[b * 3 + axis]! - mesh.positions[a * 3 + axis]!,
                      )
                      const ac = [0, 1, 2].map(
                        (axis) => mesh.positions[c * 3 + axis]! - mesh.positions[a * 3 + axis]!,
                      )
                      normal[0] += ab[1]! * ac[2]! - ab[2]! * ac[1]!
                      normal[1] += ab[2]! * ac[0]! - ab[0]! * ac[2]!
                      normal[2] += ab[0]! * ac[1]! - ab[1]! * ac[0]!
                    }
                    const length = Math.hypot(normal[0], normal[1], normal[2]) || 1
                    const distance = extrude
                    applyMatrix(
                      translationMatrix([
                        (normal[0] / length) * distance,
                        (normal[1] / length) * distance,
                        (normal[2] / length) * distance,
                      ]),
                      'editorMeshEditMove',
                    )
                  }}
                >
                  {messages.editorMeshEditMove} {messages.editorMeshEditNormal}
                </button>
              )}
            </div>
            <div className="param-grid">
              <label className="field inline">
                <TruncatedText text={messages.editorModifierAxis} />
                <SelectField
                  ariaLabel={messages.editorModifierAxis}
                  value={rotateAxis}
                  options={[
                    { value: 'x', label: 'X' },
                    { value: 'y', label: 'Y' },
                    { value: 'z', label: 'Z' },
                  ]}
                  onChange={(value) => setRotateAxis(value as 'x' | 'y' | 'z')}
                />
              </label>
              <NumberField
                label={`${messages.editorMeshEditRotate}°`}
                value={rotate[rotateAxis === 'x' ? 0 : rotateAxis === 'y' ? 1 : 2]!}
                step={1}
                onChange={(value) => {
                  const next = [...rotate] as [number, number, number]
                  next[rotateAxis === 'x' ? 0 : rotateAxis === 'y' ? 1 : 2] = value
                  setRotate(next)
                }}
              />
            </div>
            <div className="mesh-edit-actions">
              <button
                type="button"
                className="button button-ghost button-sm"
                disabled={selected.size === 0}
                onClick={() => {
                  const target = selection()
                  if (!target || !mesh) {
                    setStatus(messages.editorMeshEditNoSelection)
                    return
                  }
                  const axis: [number, number, number] =
                    rotateAxis === 'x' ? [1, 0, 0] : rotateAxis === 'y' ? [0, 1, 0] : [0, 0, 1]
                  const degrees = rotate[rotateAxis === 'x' ? 0 : rotateAxis === 'y' ? 1 : 2]!
                  applyMatrix(
                    rotationMatrix(target.pivot, axis, (degrees * Math.PI) / 180),
                    'editorMeshEditRotate',
                  )
                  setRotate([0, 0, 0])
                  void mesh
                }}
              >
                {messages.editorMeshEditApply} {messages.editorMeshEditRotate}
              </button>
            </div>
            <div className="param-grid">
              <NumberField
                label={messages.editorMeshEditScale}
                value={scale}
                step={0.01}
                min={0.01}
                onChange={setScale}
              />
            </div>
            <div className="mesh-edit-actions">
              <button
                type="button"
                className="button button-ghost button-sm"
                disabled={selected.size === 0}
                onClick={() => {
                  const target = selection()
                  if (!target) {
                    setStatus(messages.editorMeshEditNoSelection)
                    return
                  }
                  applyMatrix(scalingMatrix(target.pivot, scale), 'editorMeshEditScale')
                  setScale(1)
                }}
              >
                {messages.editorMeshEditApply} {messages.editorMeshEditScale}
              </button>
            </div>
          </div>

          {mode === 'face' && (
            <div className="mesh-edit-section">
              <div className="mesh-edit-op-row">
                <TruncatedText
                  className="mesh-edit-op-label"
                  text={`${messages.editorMeshEditExtrude} (${displayFactor === 1 ? 'm' : 'mm'})`}
                />
                <div className="mesh-edit-op-controls">
                  <NumberField
                    bare
                    label={`${messages.editorMeshEditExtrude} (${displayFactor === 1 ? 'm' : 'mm'})`}
                    value={roundLength(extrude * displayFactor)}
                    step={0.01 * displayFactor}
                    onChange={(value) => setExtrude(roundLength(value / displayFactor))}
                  />
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    disabled={selectedFaces.length === 0}
                    onClick={runExtrude}
                  >
                    {messages.editorMeshEditExtrude}
                  </button>
                </div>
              </div>
              <div className="mesh-edit-op-row">
                <TruncatedText
                  className="mesh-edit-op-label"
                  text={`${messages.editorMeshEditInset} (${displayFactor === 1 ? 'm' : 'mm'})`}
                />
                <div className="mesh-edit-op-controls">
                  <NumberField
                    bare
                    label={`${messages.editorMeshEditInset} (${displayFactor === 1 ? 'm' : 'mm'})`}
                    value={roundLength(inset * displayFactor)}
                    step={0.005 * displayFactor}
                    min={0.0001 * displayFactor}
                    onChange={(value) =>
                      setInset(Math.max(0.0001, roundLength(value / displayFactor)))
                    }
                  />
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    disabled={selectedFaces.length === 0}
                    onClick={runInset}
                  >
                    {messages.editorMeshEditInset}
                  </button>
                </div>
              </div>
              <div className="param-grid">
                <NumberField
                  label={messages.editorMeshEditLevels}
                  value={subdivideLevels}
                  integer
                  min={1}
                  max={3}
                  onChange={(value) => setSubdivideLevels(Math.round(value))}
                />
                <TriStateCheck
                  label={messages.editorMeshEditSmooth}
                  checked={subdivideSmooth}
                  onChange={setSubdivideSmooth}
                />
              </div>
              <div className="mesh-edit-actions">
                <button
                  type="button"
                  className="button button-ghost button-sm"
                  disabled={selectedFaces.length === 0}
                  onClick={runSubdivide}
                >
                  {messages.editorMeshEditSubdivide}
                </button>
              </div>
              <div className="mesh-edit-actions">
                <button
                  type="button"
                  className="button button-ghost button-sm"
                  disabled={selectedFaces.length === 0}
                  onClick={runSeparate}
                >
                  {messages.editorMeshEditSeparate}
                </button>
              </div>
              <div className="mesh-edit-op-row">
                <TruncatedText
                  className="mesh-edit-op-label"
                  text={messages.editorMeshEditFaceMaterial}
                />
                <div className="mesh-edit-op-controls">
                  <SelectField
                    ariaLabel={messages.editorMeshEditFaceMaterial}
                    value={faceMaterial || materialOptions[0]?.value || ''}
                    options={materialOptions}
                    onChange={setFaceMaterial}
                  />
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    disabled={selectedFaces.length === 0}
                    onClick={assignFaceMaterial}
                  >
                    {messages.editorMeshEditApply}
                  </button>
                </div>
              </div>
              <small className="field-hint">{messages.editorMeshEditFaceMaterialHint}</small>
              <div className="field-hint">
                {[...counts.entries()].map(([slot, count]) => (
                  <span key={slot} style={{ marginRight: 8 }}>
                    {slot + 1}: {formatWebMessage(messages.editorMeshEditFaceCount, { count })}
                  </span>
                ))}
              </div>
            </div>
          )}

          {mode === 'edge' && (
            <div className="mesh-edit-section">
              <div className="param-grid">
                <NumberField
                  label={`${messages.editorMeshEditBevel} (${displayFactor === 1 ? 'm' : 'mm'})`}
                  value={roundLength(bevel * displayFactor)}
                  step={0.001 * displayFactor}
                  min={0.0001 * displayFactor}
                  onChange={(value) =>
                    setBevel(Math.max(0.0001, roundLength(value / displayFactor)))
                  }
                />
                <NumberField
                  label={messages.editorMeshEditSegments}
                  value={bevelSegments}
                  integer
                  min={1}
                  max={8}
                  onChange={(value) => setBevelSegments(Math.round(value))}
                />
              </div>
              <div className="mesh-edit-actions">
                <button
                  type="button"
                  className="button button-ghost button-sm"
                  disabled={selected.size === 0}
                  onClick={runBevel}
                >
                  {messages.editorMeshEditBevel}
                </button>
              </div>
            </div>
          )}

          <div className="mesh-edit-section">
            <div className="param-grid">
              <NumberField
                label={messages.editorMeshEditTolerance}
                value={mergeTolerance}
                step={0.0001}
                min={0}
                max={0.1}
                onChange={setMergeTolerance}
              />
              <TriStateCheck
                label={messages.editorMeshEditMergeAcrossUv}
                checked={mergeAcrossUv}
                onChange={setMergeAcrossUv}
              />
            </div>
            {mergeAcrossUv && (
              <small className="field-hint">{messages.editorMeshEditMergeAcrossUvHint}</small>
            )}
            <div className="mesh-edit-actions">
              <button type="button" className="button button-ghost button-sm" onClick={runMerge}>
                {messages.editorMeshEditMerge}
              </button>
            </div>
          </div>

          {error && <p className="alert alert-error">{error}</p>}
        </>
      )}
    </InspectorBlock>
  )
}

function MaterialSlotsPanel({
  node,
  materialOptions,
  defaultMaterialId,
}: {
  node: MeshSceneNodeV3
  materialOptions: SelectOption[]
  defaultMaterialId: string | null
}) {
  const { messages } = useWebPreferences()
  const patchNode = useEditorStore((state) => state.patchNode)
  const slots = node.materialSlots ?? []
  const groupCount = useMemo(
    () => (slots.length > 0 ? geometryGroupCount(node) : 0),
    [node, slots.length],
  )
  const options = useMemo(
    () => materialOptions.filter((option) => option.value !== ''),
    [materialOptions],
  )

  const commit = (nextSlots: string[], nextGroups?: number[]) => {
    patchNode(node.id, {
      materialSlots: nextSlots.length > 0 ? nextSlots : undefined,
      groupSlots: nextGroups && nextGroups.length > 0 ? nextGroups : undefined,
    })
  }

  const addSlot = () => {
    const fallback = defaultMaterialId ?? options[0]?.value
    if (!fallback || slots.length >= MODIFIER_LIMITS.materialSlots) return
    commit([...slots, fallback], node.groupSlots)
  }
  const removeSlot = (index: number) => {
    const nextSlots = slots.filter((_, slotIndex) => slotIndex !== index)
    const nextGroups = node.groupSlots?.map((slot) =>
      slot === index ? 0 : slot > index ? slot - 1 : slot,
    )
    commit(nextSlots, nextGroups)
  }
  const moveSlot = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= slots.length) return
    const nextSlots = [...slots]
    const [item] = nextSlots.splice(index, 1)
    if (!item) return
    nextSlots.splice(target, 0, item)
    const nextGroups = node.groupSlots?.map((slot) => {
      if (slot === index) return target
      if (slot === target) return index
      return slot
    })
    commit(nextSlots, nextGroups)
  }
  const setSlotMaterial = (index: number, materialId: string) => {
    if (!materialId) return
    const nextSlots = [...slots]
    nextSlots[index] = materialId
    commit(nextSlots, node.groupSlots)
  }
  const setGroupSlot = (groupIndex: number, slot: number) => {
    const nextGroups = Array.from({ length: groupCount }, (_, index) => {
      if (index === groupIndex) return slot
      return node.groupSlots?.[index] ?? 0
    })
    commit(slots, nextGroups)
  }

  return (
    <InspectorBlock
      title={messages.editorMaterialSlots}
      action={
        <button
          type="button"
          className="icon-button tiny"
          title={messages.editorMaterialSlotAdd}
          aria-label={messages.editorMaterialSlotAdd}
          disabled={
            !defaultMaterialId && options.length === 0
              ? true
              : slots.length >= MODIFIER_LIMITS.materialSlots
          }
          onClick={addSlot}
        >
          <Plus size={12} aria-hidden="true" />
        </button>
      }
    >
      {slots.length === 0 ? (
        <small className="field-hint">{messages.editorMaterialSlotEmpty}</small>
      ) : (
        <>
          {slots.map((slotId, index) => (
            <div className="param-grid material-slot-row" key={`${slotId}:${index}`}>
              <SelectField
                ariaLabel={messages.editorMaterialSlots}
                value={slotId}
                options={options}
                onChange={(value) => setSlotMaterial(index, value)}
              />
              <div className="inspector-actions">
                <button
                  type="button"
                  className="icon-button tiny"
                  title={messages.editorMoveUp}
                  aria-label={messages.editorMoveUp}
                  disabled={index === 0}
                  onClick={() => moveSlot(index, -1)}
                >
                  <ArrowUp size={12} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button tiny"
                  title={messages.editorMoveDown}
                  aria-label={messages.editorMoveDown}
                  disabled={index === slots.length - 1}
                  onClick={() => moveSlot(index, 1)}
                >
                  <ArrowDown size={12} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="icon-button tiny danger"
                  title={messages.delete}
                  aria-label={messages.delete}
                  onClick={() => removeSlot(index)}
                >
                  <Trash2 size={12} aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
          {groupCount > 1 && (
            <>
              <div className="material-subhead">{messages.editorMaterialSlotGroups}</div>
              {Array.from({ length: groupCount }, (_, groupIndex) => (
                <label className="field inline material-slot-group" key={groupIndex}>
                  <TruncatedText
                    text={formatWebMessage(messages.editorMaterialSlotGroup, {
                      index: groupIndex + 1,
                    })}
                  />
                  <SelectField
                    ariaLabel={formatWebMessage(messages.editorMaterialSlotGroup, {
                      index: groupIndex + 1,
                    })}
                    value={String(node.groupSlots?.[groupIndex] ?? 0)}
                    options={slots.map((_, slotIndex) => ({
                      value: String(slotIndex),
                      label: `${slotIndex + 1} · ${
                        options.find((option) => option.value === slots[slotIndex])?.label ??
                        slots[slotIndex]
                      }`,
                    }))}
                    onChange={(value) => setGroupSlot(groupIndex, Number(value))}
                  />
                </label>
              ))}
            </>
          )}
          <small className="field-hint">{messages.editorMaterialSlotGroupHint}</small>
          <small className="field-hint">{messages.editorMaterialSlotFallbackHint}</small>
        </>
      )}
      {slots.length >= MODIFIER_LIMITS.materialSlots && (
        <small className="field-hint">
          {formatWebMessage(messages.editorMaterialSlotLimit, {
            limit: MODIFIER_LIMITS.materialSlots,
          })}
        </small>
      )}
    </InspectorBlock>
  )
}

/** label 占 1/3，控件区占 2/3；label 后的动作按钮留在左列，两行共用网格对齐。 */
function MaterialFieldRow({
  label,
  action,
  children,
}: {
  label: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="param-grid equal-3 material-field-row">
      <div className="material-field-label-cell">
        <TruncatedText className="material-field-label" text={label} />
        {action}
      </div>
      <div className="material-field-controls">{children}</div>
    </div>
  )
}

/** 动作项使用不可能与模板 UUID 冲突的保留值。 */
const MATERIAL_DUPLICATE_CURRENT = '__duplicate_current__'

function MaterialCreatePicker({
  templates,
  onDuplicate,
  onCreate,
}: {
  templates: PublicMaterial[]
  onDuplicate: () => void
  onCreate: (template: PublicMaterial) => void
}) {
  const { messages } = useWebPreferences()

  return (
    <MaterialFieldRow
      label={messages.editorMaterialNew}
      action={<FieldHelp text={messages.editorMaterialCreateHint} />}
    >
      <SelectField
        ariaLabel={messages.editorMaterialNew}
        value=""
        options={[
          { value: '', label: messages.editorMaterialNew },
          { value: MATERIAL_DUPLICATE_CURRENT, label: messages.editorMaterialDuplicateCurrent },
          ...templates.map((item) => ({ value: item.id, label: item.name })),
        ]}
        onChange={(value) => {
          if (value === MATERIAL_DUPLICATE_CURRENT) {
            onDuplicate()
            return
          }
          const template = templates.find((item) => item.id === value)
          if (template) onCreate(template)
        }}
      />
    </MaterialFieldRow>
  )
}

function TriStateCheck({
  label,
  checked,
  mixed = false,
  onChange,
}: {
  label: string
  checked: boolean
  /** 多选节点取值不一致时显示半程开关，点击后统一为开启。 */
  mixed?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <div className={`field switch-field${mixed ? ' is-mixed' : ''}`}>
      <TruncatedText text={label} />
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        title={label}
        className="snap-switch"
        onClick={() => onChange(!checked)}
      >
        <span className="snap-switch-knob" aria-hidden="true" />
      </button>
    </div>
  )
}

function SnapSettings() {
  const { messages } = useWebPreferences()
  const scene = useEditorStore((state) => state.scene)
  const snapEnabled = useEditorStore((state) => state.snapEnabled)
  const toggleSnap = useEditorStore((state) => state.toggleSnap)
  const setSnapStep = useEditorStore((state) => state.setSnapStep)
  if (!scene) return null

  const snap = scene.editor.snap
  return (
    <InspectorBlock
      title={messages.editorSnap}
      action={
        <button
          type="button"
          role="switch"
          aria-checked={snapEnabled}
          aria-label={messages.editorSnapEnabled}
          title={messages.editorSnapEnabled}
          className="snap-switch"
          onClick={() => toggleSnap()}
        >
          <span className="snap-switch-knob" aria-hidden="true" />
        </button>
      }
    >
      <div className="param-grid equal-3">
        <NumberField
          label={messages.editorSnapTranslate}
          value={snap.translate}
          step={0.005}
          min={0.001}
          max={1000}
          onChange={(value) => setSnapStep('translate', value)}
        />
        <NumberField
          label={messages.editorSnapRotate}
          value={snap.rotate}
          step={1}
          min={1}
          max={360}
          onChange={(value) => setSnapStep('rotate', value)}
        />
        <NumberField
          label={messages.editorSnapScale}
          value={snap.scale}
          step={0.01}
          min={0.001}
          max={100}
          onChange={(value) => setSnapStep('scale', value)}
        />
      </div>
    </InspectorBlock>
  )
}

function aggregateNumber(values: number[]): { value: number; mixed: boolean } {
  const first = values[0] ?? 0
  return { value: first, mixed: values.some((value) => !Object.is(value, first)) }
}

function aggregateString(values: Array<string | null | undefined>): {
  value: string | null
  mixed: boolean
} {
  const first = values[0] ?? null
  return { value: first, mixed: values.some((value) => (value ?? null) !== first) }
}

function aggregateVector(values: Array<[number, number, number]>): {
  value: [number, number, number]
  mixed: [boolean, boolean, boolean]
} {
  const first = values[0] ?? [0, 0, 0]
  const mixed = [0, 1, 2].map((index) =>
    values.some((value) => !Object.is(value[index], first[index])),
  ) as [boolean, boolean, boolean]
  return { value: first, mixed }
}

function rotationDegrees(rotation: [number, number, number, number]): [number, number, number] {
  const euler = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(...rotation), 'XYZ')
  return [
    THREE.MathUtils.radToDeg(euler.x),
    THREE.MathUtils.radToDeg(euler.y),
    THREE.MathUtils.radToDeg(euler.z),
  ]
}

function hasGeometryParams(geometry: EditableGeometry | ModelGeometry): boolean {
  if (isCustomGeometry(geometry as unknown)) return false
  if (isModelGeometry(geometry) || isSweepGeometry(geometry)) return false
  return (
    (getGeometryDefinition(geometry.shape)?.params.length ?? 0) > 0 ||
    Object.keys(geometry.params).length > 0
  )
}

function geometryDiffersFromDefaults(geometry: EditableGeometry | ModelGeometry): boolean {
  if (isCustomGeometry(geometry as unknown)) return false
  if (isModelGeometry(geometry) || isSweepGeometry(geometry)) return false
  const defaults = resetGeometryToDefaults(geometry)
  const currentParams = geometry.params as Record<string, number>
  const defaultParams = ('params' in defaults ? defaults.params : {}) as Record<string, number>
  const keys = new Set([...Object.keys(currentParams), ...Object.keys(defaultParams)])
  if ([...keys].some((key) => currentParams[key] !== defaultParams[key])) return true

  if (hasWallOpenings(geometry)) {
    const defaultOpenings = hasWallOpenings(defaults) ? defaults.openings : []
    if (JSON.stringify(geometry.openings) !== JSON.stringify(defaultOpenings)) return true
  }

  return 'profile' in geometry && 'profile' in defaults
    ? geometry.profile !== defaults.profile
    : false
}

function isGeometryResettable(geometry: EditableGeometry | ModelGeometry): boolean {
  return hasGeometryParams(geometry) && geometryDiffersFromDefaults(geometry)
}

/** 洞口编辑用的墙长：矩形/三角/梯形墙为 width，圆柱墙为展开后的中面弧长。 */
function wallEditWidth(
  geometry: WallGeometry | WedgeGeometry | TrapezoidWallGeometry | CylinderWallGeometry,
): number {
  return geometry.shape === 'cylinderWall'
    ? cylinderWallArcLength(geometry.params)
    : geometry.params.width
}

function nextWallOpening(
  geometry: WallGeometry | WedgeGeometry | TrapezoidWallGeometry | CylinderWallGeometry,
  kind: WallOpening['kind'] = 'window',
): WallOpening | null {
  // 三角墙 / 梯形墙只有窗洞：落地门洞需要墙体几何的底部缺口
  const profileWall = geometry.shape === 'wedge' || geometry.shape === 'trapezoidWall'
  if (profileWall && kind === 'door') return null

  const wallWidth = wallEditWidth(geometry)
  const wallHeight = geometry.params.height
  const margin = WALL_OPENING_MARGIN
  const maxWidth = wallWidth - margin * 2
  const maxHeight = kind === 'door' ? wallHeight : wallHeight - margin * 2
  if (maxWidth < WALL_OPENING_MIN_SIZE || maxHeight < WALL_OPENING_MIN_SIZE) return null

  const width = Math.min(1.2, maxWidth)
  const height = Math.min(kind === 'door' ? 2.1 : 1.2, maxHeight)
  const minX = margin + width / 2
  const maxX = Math.max(minX, wallWidth - margin - width / 2)
  const step = width + WALL_OPENING_MIN_GAP

  const ceiling = (candidateX: number): number => wallProfileCeiling(geometry, candidateX)

  const make = (x: number, nextHeight: number, y: number): WallOpening => ({
    id: `op_${Math.random().toString(36).slice(2, 10)}`,
    kind,
    shape: 'rect',
    x: roundLength(x),
    y: roundLength(y),
    width: roundLength(width),
    height: roundLength(nextHeight),
  })

  const fits = (x: number, nextHeight: number, y: number) =>
    geometry.openings.every((opening) => {
      return (
        x + width / 2 + WALL_OPENING_MIN_GAP <= opening.x - opening.width / 2 ||
        opening.x + opening.width / 2 + WALL_OPENING_MIN_GAP <= x - width / 2 ||
        y + nextHeight + WALL_OPENING_MIN_GAP <= opening.y ||
        opening.y + wallOpeningHeight(opening) + WALL_OPENING_MIN_GAP <= y
      )
    })

  const place = (x: number): WallOpening | null => {
    const maxTop = Math.min(ceiling(x - width / 2), ceiling(x), ceiling(x + width / 2))
    const available = maxTop - margin
    if (available < WALL_OPENING_MIN_SIZE) return null
    const nextHeight = Math.min(height, available)
    const y =
      kind === 'door' ? 0 : Math.max(margin, Math.min(0.9, Math.max(margin, maxTop - nextHeight)))
    return fits(x, nextHeight, y) ? make(x, nextHeight, y) : null
  }

  for (let x = minX; x <= maxX + 1e-6; x += step) {
    const opening = place(x)
    if (opening) return opening
  }
  const fallbackX = Math.min(maxX, Math.max(minX, wallWidth / 2))
  return place(fallbackX)
}

/** 尺寸变化后把洞口收进新轮廓；返回 null 表示该几何没有洞口需要兜底。 */
function fitOpeningsAfterResize(
  geometry: EditableGeometry,
  nextParams: Record<string, number>,
): EditableGeometry | null {
  if (!hasWallOpenings(geometry)) return null
  if (geometry.shape === 'wedge') {
    return {
      ...geometry,
      params: nextParams as WedgeGeometry['params'],
      openings: fitWedgeOpenings(nextParams.width, nextParams.height, geometry.openings),
    }
  }
  if (geometry.shape === 'trapezoidWall') {
    const leftAngle =
      typeof nextParams.leftAngle === 'number' ? nextParams.leftAngle : geometry.params.leftAngle
    const rightAngle =
      typeof nextParams.rightAngle === 'number' ? nextParams.rightAngle : geometry.params.rightAngle
    return {
      ...geometry,
      params: nextParams as TrapezoidWallGeometry['params'],
      openings: fitTrapezoidWallOpenings(
        { width: nextParams.width, leftAngle, rightAngle, height: nextParams.height },
        geometry.openings,
      ),
    }
  }
  if (geometry.shape === 'cylinderWall') {
    return {
      ...geometry,
      params: nextParams as CylinderWallGeometry['params'],
      openings: fitCylinderWallOpenings(
        {
          radius: nextParams.radius,
          arcAngle: nextParams.arcAngle,
          height: nextParams.height,
        },
        geometry.openings,
      ),
    }
  }
  return {
    ...geometry,
    params: nextParams as WallGeometry['params'],
    openings: fitWallOpenings(nextParams.width, nextParams.height, geometry.openings),
  }
}

/** 墙体 / 三角墙 / 梯形墙 / 圆柱墙的门窗洞编辑；多选时由外层隐藏，避免批量写入不同几何的洞。 */
function WallOpeningsEditor<
  G extends WallGeometry | WedgeGeometry | TrapezoidWallGeometry | CylinderWallGeometry,
>({
  geometry,
  displayFactor,
  onChange,
}: {
  geometry: G
  displayFactor: number
  onChange: (next: G, options?: { record?: boolean }) => void
}) {
  const { messages } = useWebPreferences()
  // 三角墙 / 梯形墙的洞口沿各自轮廓收敛，且都不支持落地门洞；圆柱墙按弧长展开。
  const profileWall = geometry.shape === 'wedge' || geometry.shape === 'trapezoidWall'
  const wallWidth = wallEditWidth(geometry)
  const wallHeight = geometry.params.height
  const validate = (width: number, height: number, openings: readonly WallOpening[]) =>
    geometry.shape === 'wedge'
      ? validateWedgeOpenings(width, height, openings)
      : geometry.shape === 'trapezoidWall'
        ? validateTrapezoidWallOpenings(
            {
              width,
              leftAngle: geometry.params.leftAngle,
              rightAngle: geometry.params.rightAngle,
              height,
            },
            openings,
          )
        : geometry.shape === 'cylinderWall'
          ? validateCylinderWallOpenings(
              { radius: geometry.params.radius, arcAngle: geometry.params.arcAngle, height },
              openings,
            )
          : validateWallOpenings(width, height, openings)
  const fit = (width: number, height: number, openings: readonly WallOpening[]) =>
    geometry.shape === 'wedge'
      ? fitWedgeOpenings(width, height, openings)
      : geometry.shape === 'trapezoidWall'
        ? fitTrapezoidWallOpenings(
            {
              width,
              leftAngle: geometry.params.leftAngle,
              rightAngle: geometry.params.rightAngle,
              height,
            },
            openings,
          )
        : geometry.shape === 'cylinderWall'
          ? fitCylinderWallOpenings(
              { radius: geometry.params.radius, arcAngle: geometry.params.arcAngle, height },
              openings,
            )
          : fitWallOpenings(width, height, openings)
  const issues = validate(wallWidth, wallHeight, geometry.openings)
  const invalidIds = new Set(
    issues.map((issue) => issue.openingId).filter((id): id is string => Boolean(id)),
  )
  const limitReached = geometry.openings.length >= WALL_OPENING_MAX
  const canAddWindow = !limitReached && nextWallOpening(geometry, 'window') !== null
  const canAddDoor = !profileWall && !limitReached && nextWallOpening(geometry, 'door') !== null

  const updateOpening = (id: string, patch: Partial<WallOpening>) => {
    onChange(
      {
        ...geometry,
        openings: geometry.openings.map((opening) => {
          if (opening.id !== id) return opening
          const [fitted] = fit(wallWidth, wallHeight, [{ ...opening, ...patch }])
          return fitted ?? opening
        }),
      },
      { record: false },
    )
  }

  return (
    <div className="wall-openings">
      <div className="wall-openings-head">
        <strong>{messages.editorWallOpenings}</strong>
        <span className="wall-openings-count">
          {geometry.openings.length}/{WALL_OPENING_MAX}
        </span>
        <div className="wall-openings-actions">
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorWallAddWindow}
            aria-label={messages.editorWallAddWindow}
            disabled={!canAddWindow}
            onClick={() => {
              const opening = nextWallOpening(geometry, 'window')
              if (!opening) return
              onChange({ ...geometry, openings: [...geometry.openings, opening] })
            }}
          >
            <AppWindow size={12} aria-hidden="true" />
          </button>
          {!profileWall && (
            <button
              type="button"
              className="icon-button tiny"
              title={messages.editorWallAddDoor}
              aria-label={messages.editorWallAddDoor}
              disabled={!canAddDoor}
              onClick={() => {
                const opening = nextWallOpening(geometry, 'door')
                if (!opening) return
                onChange({ ...geometry, openings: [...geometry.openings, opening] })
              }}
            >
              <DoorOpen size={12} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      {geometry.openings.length === 0 ? (
        <p className="field-hint">{messages.editorWallEmpty}</p>
      ) : (
        <div className="wall-opening-list">
          {geometry.openings.map((opening, index) => {
            const margin = WALL_OPENING_MARGIN
            const isDoor = opening.kind === 'door'
            const openingNumber =
              geometry.openings.slice(0, index).filter((item) => item.kind === opening.kind)
                .length + 1
            const minX = margin + opening.width / 2
            const maxX = Math.max(minX, wallWidth - margin - opening.width / 2)
            const maxSill = Math.max(
              margin,
              geometry.params.height - margin - wallOpeningHeight(opening),
            )
            const maxOpeningHeight = isDoor
              ? geometry.params.height
              : geometry.params.height - margin * 2
            const minOpeningHeight =
              opening.shape === 'arch'
                ? Math.max(WALL_OPENING_MIN_SIZE, opening.width / 2)
                : WALL_OPENING_MIN_SIZE
            const maxOpeningWidth = Math.max(
              WALL_OPENING_MIN_SIZE,
              Math.min(
                wallWidth - margin * 2,
                opening.shape === 'arch'
                  ? opening.height * 2
                  : opening.shape === 'circle'
                    ? maxOpeningHeight
                    : Number.POSITIVE_INFINITY,
              ),
            )
            return (
              <article
                key={opening.id}
                className={
                  invalidIds.has(opening.id) ? 'wall-opening-card is-invalid' : 'wall-opening-card'
                }
              >
                <header>
                  <span className="wall-opening-title">
                    <strong>
                      {isDoor ? messages.editorWallKindDoor : messages.editorWallKindWindow}{' '}
                      {openingNumber}
                    </strong>
                  </span>
                  <SelectField
                    value={opening.shape}
                    ariaLabel={messages.editorWallShape}
                    options={[
                      { value: 'rect', label: messages.editorWallShapeRect },
                      { value: 'arch', label: messages.editorWallShapeArch },
                      ...(isDoor
                        ? []
                        : [{ value: 'circle', label: messages.editorWallShapeCircle }]),
                    ]}
                    onChange={(value) => {
                      const shape =
                        value === 'arch' ? 'arch' : value === 'circle' ? 'circle' : 'rect'
                      const maxHeight =
                        geometry.params.height - (opening.kind === 'door' ? 0 : WALL_OPENING_MARGIN)
                      if (shape === 'circle') {
                        const diameter = roundLength(
                          Math.min(
                            Math.max(opening.width, WALL_OPENING_MIN_SIZE),
                            Math.max(
                              WALL_OPENING_MIN_SIZE,
                              Math.min(wallWidth - WALL_OPENING_MARGIN * 2, maxHeight),
                            ),
                          ),
                        )
                        updateOpening(opening.id, { shape, width: diameter, height: diameter })
                        return
                      }
                      const height =
                        shape === 'arch'
                          ? Math.min(Math.max(opening.height, opening.width / 2 + 0.02), maxHeight)
                          : opening.height
                      const width =
                        shape === 'arch'
                          ? Math.min(opening.width, Math.max(WALL_OPENING_MIN_SIZE, height * 2))
                          : opening.width
                      updateOpening(opening.id, {
                        shape,
                        height: roundLength(height),
                        width: roundLength(width),
                      })
                    }}
                  />
                  <div className="wall-opening-card-actions">
                    <button
                      type="button"
                      className="icon-button tiny"
                      title={messages.editorDuplicateNode}
                      aria-label={messages.editorDuplicateNode}
                      disabled={limitReached}
                      onClick={() => {
                        const duplicated: WallOpening = {
                          ...opening,
                          id: `op_${Math.random().toString(36).slice(2, 10)}`,
                        }
                        onChange({
                          ...geometry,
                          openings: [
                            ...geometry.openings.slice(0, index + 1),
                            duplicated,
                            ...geometry.openings.slice(index + 1),
                          ],
                        })
                      }}
                    >
                      <Copy size={12} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-button tiny danger"
                      title={messages.editorWallDeleteOpening}
                      aria-label={messages.editorWallDeleteOpening}
                      onClick={() =>
                        onChange({
                          ...geometry,
                          openings: geometry.openings.filter((item) => item.id !== opening.id),
                        })
                      }
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  </div>
                </header>
                <div className="wall-opening-grid">
                  <NumberField
                    label={messages.editorWallOffset}
                    value={roundLength(opening.x * displayFactor)}
                    step={0.01 * displayFactor}
                    min={roundLength(minX * displayFactor)}
                    max={roundLength(maxX * displayFactor)}
                    onChange={(next) =>
                      updateOpening(opening.id, { x: roundLength(next / displayFactor) })
                    }
                  />
                  {opening.kind === 'door' ? (
                    <div className="number-field wall-opening-readonly">
                      <TruncatedText text={messages.editorWallSill} />
                      <input type="text" value="0" readOnly tabIndex={-1} />
                    </div>
                  ) : (
                    <NumberField
                      label={messages.editorWallSill}
                      value={roundLength(opening.y * displayFactor)}
                      step={0.01 * displayFactor}
                      min={roundLength(margin * displayFactor)}
                      max={roundLength(maxSill * displayFactor)}
                      onChange={(next) =>
                        updateOpening(opening.id, { y: roundLength(next / displayFactor) })
                      }
                    />
                  )}
                  <NumberField
                    label={
                      opening.shape === 'circle'
                        ? messages.editorWallDiameter
                        : messages.editorParamWidth
                    }
                    value={roundLength(opening.width * displayFactor)}
                    step={0.01 * displayFactor}
                    min={WALL_OPENING_MIN_SIZE * displayFactor}
                    max={roundLength(maxOpeningWidth * displayFactor)}
                    onChange={(next) => {
                      const width = roundLength(next / displayFactor)
                      updateOpening(
                        opening.id,
                        opening.shape === 'circle' ? { width, height: width } : { width },
                      )
                    }}
                  />
                  {opening.shape === 'circle' ? (
                    <div className="number-field wall-opening-readonly">
                      <TruncatedText text={messages.editorParamHeight} />
                      <input
                        type="text"
                        value={String(roundLength(opening.width * displayFactor))}
                        readOnly
                        tabIndex={-1}
                      />
                    </div>
                  ) : (
                    <NumberField
                      label={messages.editorParamHeight}
                      value={roundLength(opening.height * displayFactor)}
                      step={0.01 * displayFactor}
                      min={Math.min(minOpeningHeight, maxOpeningHeight) * displayFactor}
                      max={roundLength(maxOpeningHeight * displayFactor)}
                      onChange={(next) =>
                        updateOpening(opening.id, { height: roundLength(next / displayFactor) })
                      }
                    />
                  )}
                </div>
                {opening.shape === 'circle' && (
                  <small className="field-hint">{messages.editorWallCircleHint}</small>
                )}
                {invalidIds.has(opening.id) && (
                  <small className="field-error">{messages.editorWallInvalid}</small>
                )}
              </article>
            )
          })}
        </div>
      )}
      {issues.length > 0 && <div className="alert alert-error">{messages.editorWallInvalid}</div>}
      {limitReached && <small className="field-hint">{messages.editorWallLimit}</small>}
    </div>
  )
}

function ModelGeometryInfo({ geometry }: { geometry: ModelGeometry }) {
  const { messages } = useWebPreferences()
  const { status, manifest } = useModelManifest(geometry.modelId)
  const triangleCount =
    manifest?.triangleCount === undefined
      ? '—'
      : new Intl.NumberFormat().format(manifest.triangleCount)

  return (
    <div className="model-geometry-info">
      <dl className="model-meta">
        <div>
          <dt>{messages.editorModelSource}</dt>
          <dd title={manifest?.name ?? geometry.modelId}>{manifest?.name ?? geometry.modelId}</dd>
        </div>
        <div>
          <dt>{messages.editorModelFormat}</dt>
          <dd>{manifest?.format ? manifest.format.toUpperCase() : '—'}</dd>
        </div>
        <div>
          <dt>{messages.editorModelMesh}</dt>
          <dd title={geometry.meshKey}>{geometry.meshKey}</dd>
        </div>
        <div>
          <dt>{messages.editorModelTriangles}</dt>
          <dd>{triangleCount}</dd>
        </div>
      </dl>
      {status === 'loading' && <p className="muted small">{messages.editorModelLoading}</p>}
      {status === 'missing' && <p className="alert alert-error">{messages.editorModelMissing}</p>}
    </div>
  )
}

/** 自定义网格信息：显示顶点/三角面与来源，参数区不适用于 custom 几何。 */
function CustomGeometryInfo({ geometry }: { geometry: CustomGeometry }) {
  const { messages } = useWebPreferences()
  const vertexCount = geometry.positions.length / 3
  const triangleCount = geometry.indices.length / 3
  const format = new Intl.NumberFormat()

  return (
    <div className="model-geometry-info">
      <dl className="model-meta">
        <div>
          <dt>{messages.editorMeshEditVertex}</dt>
          <dd>{format.format(vertexCount)}</dd>
        </div>
        <div>
          <dt>{messages.editorMeshEditTriangles}</dt>
          <dd>{format.format(triangleCount)}</dd>
        </div>
        <div>
          <dt>UV</dt>
          <dd>{geometry.uvs ? '✓' : '—'}</dd>
        </div>
      </dl>
    </div>
  )
}

/** 曲线管（sweep）参数：支点列表、截面半径、分段与曲线模式。 */
function SweepGeometryEditor({
  node,
  displayFactor,
}: {
  node: Extract<SceneNode, { type: 'mesh' }>
  displayFactor: number
}) {
  const { messages } = useWebPreferences()
  const setGeometry = useEditorStore((state) => state.setGeometry)
  const editingSweepPoints = useEditorStore((state) => state.editingSweepPoints)
  const setEditingSweepPoints = useEditorStore((state) => state.setEditingSweepPoints)

  if (!isSweepGeometry(node.geometry)) return null
  const geometry = node.geometry
  const factor = displayFactor

  const update = (patch: Partial<SweepGeometry>) => {
    setGeometry(node.id, { ...geometry, ...patch }, { record: false })
  }

  const updatePoint = (index: number, next: [number, number, number]) => {
    const points = geometry.points.map((point, current) => {
      if (current !== index) return point
      return [
        roundLength(next[0] / factor),
        roundLength(next[1] / factor),
        roundLength(next[2] / factor),
      ] as [number, number, number]
    })
    update({ points })
  }

  const addPoint = () => {
    if (geometry.points.length >= SWEEP_POINT_MAX) return
    const last = geometry.points[geometry.points.length - 1]!
    const previous = geometry.points[geometry.points.length - 2] ?? last
    const delta: [number, number, number] = [
      last[0] - previous[0],
      last[1] - previous[1],
      last[2] - previous[2],
    ]
    const length = Math.hypot(delta[0], delta[1], delta[2])
    const step: [number, number, number] =
      length > 1e-6
        ? [(delta[0] / length) * 0.05, (delta[1] / length) * 0.05, (delta[2] / length) * 0.05]
        : [0.05, 0, 0]
    update({
      points: [
        ...geometry.points,
        [
          roundLength(last[0] + step[0]),
          roundLength(last[1] + step[1]),
          roundLength(last[2] + step[2]),
        ],
      ],
    })
  }

  const removePoint = (index: number) => {
    if (geometry.points.length <= SWEEP_POINT_MIN) return
    update({ points: geometry.points.filter((_, current) => current !== index) })
  }

  return (
    <div className="param-grid sweep-params">
      <NumberField
        label={messages.editorParamRadius}
        value={roundLength(geometry.radius * factor)}
        step={0.0001 * factor}
        min={0.0001 * factor}
        onChange={(next) => update({ radius: Math.max(0.0001, next / factor) })}
      />
      <NumberField
        label={messages.editorParamTubularSegments}
        value={geometry.tubularSegments}
        step={1}
        min={2}
        max={SWEEP_TUBULAR_SEGMENTS_MAX}
        integer
        onChange={(next) => update({ tubularSegments: Math.round(next) })}
      />
      <NumberField
        label={messages.editorParamRadialSegments}
        value={geometry.radialSegments}
        step={1}
        min={SWEEP_RADIAL_SEGMENTS_MIN}
        max={SWEEP_RADIAL_SEGMENTS_MAX}
        integer
        onChange={(next) => update({ radialSegments: Math.round(next) })}
      />
      <label className="field">
        <TruncatedText text={messages.editorSweepCurveMode} />
        <SelectField
          value={geometry.curve}
          ariaLabel={messages.editorSweepCurveMode}
          options={[
            { value: 'catmullrom', label: messages.editorSweepCurveSmooth },
            { value: 'polyline', label: messages.editorSweepCurvePolyline },
          ]}
          onChange={(value) => update({ curve: value as SweepCurveMode })}
        />
      </label>
      <div className="field switch-field">
        <TruncatedText text={messages.editorMotionPathClosed} />
        <button
          type="button"
          role="switch"
          aria-checked={geometry.closed}
          aria-label={messages.editorMotionPathClosed}
          title={messages.editorMotionPathClosed}
          className="snap-switch"
          disabled={geometry.points.length < 3}
          onClick={() => update({ closed: !geometry.closed })}
        >
          <span className="snap-switch-knob" aria-hidden="true" />
        </button>
      </div>
      <div className="field switch-field">
        <TruncatedText text={messages.editorSweepEditPoints} />
        <button
          type="button"
          role="switch"
          aria-checked={editingSweepPoints}
          aria-label={messages.editorSweepEditPoints}
          title={messages.editorSweepEditPoints}
          className="snap-switch"
          onClick={() => setEditingSweepPoints(!editingSweepPoints)}
        >
          <span className="snap-switch-knob" aria-hidden="true" />
        </button>
      </div>

      <div className="sweep-points">
        <div className="sweep-points-head">
          <TruncatedText
            text={`${messages.editorSweepPoints} (${geometry.points.length}/${SWEEP_POINT_MAX})`}
          />
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorSweepAddPoint}
            aria-label={messages.editorSweepAddPoint}
            disabled={geometry.points.length >= SWEEP_POINT_MAX}
            onClick={addPoint}
          >
            <Plus size={12} aria-hidden="true" />
          </button>
        </div>
        {geometry.points.map((point, index) => (
          <div className="sweep-point-row" key={index}>
            <VectorField
              layout="rows"
              label={`P${index + 1}`}
              value={point.map((item) => roundLength(item * factor)) as [number, number, number]}
              step={0.001 * factor}
              onChange={(next) => updatePoint(index, next)}
              action={
                <button
                  type="button"
                  className="icon-button tiny danger"
                  title={messages.editorSweepRemovePoint}
                  aria-label={messages.editorSweepRemovePoint}
                  disabled={geometry.points.length <= SWEEP_POINT_MIN}
                  onClick={() => removePoint(index)}
                >
                  <Minus size={12} aria-hidden="true" />
                </button>
              }
            />
          </div>
        ))}
      </div>
    </div>
  )
}

/** 绕轴阵列：以节点自身为原型，按角度复制若干份（不复制子树）。 */
function RadialArrayForm({ node }: { node: Extract<SceneNode, { type: 'mesh' }> }) {
  const { messages } = useWebPreferences()
  const addNodes = useEditorStore((state) => state.addNodes)
  const [count, setCount] = useState(12)
  const [angle, setAngle] = useState(360)
  const [axis, setAxis] = useState<'x' | 'y' | 'z'>('y')

  const apply = () => {
    const total = Math.max(2, Math.min(64, Math.round(count)))
    const sweep = Math.max(0, Math.min(360, angle))
    const closed = sweep >= 360
    const step = closed ? sweep / total : sweep / (total - 1)
    const axisVector = new THREE.Vector3(
      axis === 'x' ? 1 : 0,
      axis === 'y' ? 1 : 0,
      axis === 'z' ? 1 : 0,
    )
    const copies: SceneNode[] = []
    for (let index = 1; index < total; index += 1) {
      if (!Number.isFinite(step) || step === 0) break
      const quaternion = new THREE.Quaternion().setFromAxisAngle(
        axisVector,
        THREE.MathUtils.degToRad(step * index),
      )
      const clone = structuredClone(node) as SceneNode
      clone.id = createSceneId('n')
      clone.name = `${node.name} ${index + 1}`.slice(0, 120)
      const position = new THREE.Vector3(...node.transform.position).applyQuaternion(quaternion)
      clone.transform.position = [position.x, position.y, position.z]
      clone.transform.rotation = new THREE.Quaternion(...node.transform.rotation)
        .premultiply(quaternion)
        .normalize()
        .toArray() as [number, number, number, number]
      copies.push(clone)
    }
    if (copies.length > 0) addNodes(copies)
  }

  return (
    <InspectorBlock title={messages.editorArray} defaultOpen={false}>
      <div className="param-grid equal-3">
        <NumberField
          label={messages.editorArrayCount}
          value={count}
          step={1}
          min={2}
          max={64}
          integer
          onChange={setCount}
        />
        <NumberField
          label={messages.editorArrayAngle}
          value={angle}
          step={15}
          min={0}
          max={360}
          onChange={setAngle}
        />
        <label className="field">
          <TruncatedText text={messages.editorMotionAxis} />
          <SelectField
            value={axis}
            ariaLabel={messages.editorMotionAxis}
            options={[
              { value: 'x', label: 'X' },
              { value: 'y', label: 'Y' },
              { value: 'z', label: 'Z' },
            ]}
            onChange={(value) => setAxis(value as 'x' | 'y' | 'z')}
          />
        </label>
        <button
          type="button"
          className="button button-ghost button-sm array-apply-button"
          disabled={!Number.isFinite(angle) || angle <= 0}
          onClick={apply}
        >
          {messages.editorArrayApply}
        </button>
      </div>
      <small className="field-hint">{messages.editorArrayHint}</small>
    </InspectorBlock>
  )
}

function InspectorBlock({
  title,
  hint,
  action,
  children,
  defaultOpen = true,
}: {
  title: ReactNode
  hint?: string
  action?: ReactNode
  children: ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  // children 可能是 [false, false] 这类数组（truthy），要用 Children 过滤出真正的节点。
  const hasBody = Children.toArray(children).length > 0

  return (
    <section className={open ? 'inspector-block is-open' : 'inspector-block'}>
      <div className={action ? 'inspector-block-head has-action' : 'inspector-block-head'}>
        <button
          type="button"
          className="inspector-block-toggle"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <ChevronRight size={12} aria-hidden="true" />
          <span>{title}</span>
        </button>
        {hint && <FieldHelp text={hint} />}
        {action && <div className="inspector-block-actions">{action}</div>}
      </div>
      {/* 开关关闭时内容为空，不渲染空 body，避免比手动折叠时多出一段间距。 */}
      {open && hasBody ? <div className="inspector-block-body">{children}</div> : null}
    </section>
  )
}

const PARAM_LABEL_KEYS: Record<string, keyof ReturnType<typeof useWebPreferences>['messages']> = {
  width: 'editorParamWidth',
  leftAngle: 'editorParamLeftAngle',
  rightAngle: 'editorParamRightAngle',
  arcAngle: 'editorParamArcAngle',
  height: 'editorParamHeight',
  depth: 'editorParamDepth',
  radius: 'editorParamRadius',
  topRadius: 'editorParamTopRadius',
  radiusTop: 'editorParamRadiusTop',
  radiusBottom: 'editorParamRadiusBottom',
  tube: 'editorParamTube',
  length: 'editorParamLength',
  segments: 'editorParamSegments',
  widthSegments: 'editorParamWidthSegments',
  heightSegments: 'editorParamHeightSegments',
  radialSegments: 'editorParamRadialSegments',
  tubularSegments: 'editorParamTubularSegments',
  capSegments: 'editorParamCapSegments',
  uSegments: 'editorParamUSegments',
  vSegments: 'editorParamVSegments',
  turns: 'editorParamTurns',
  profile: 'editorParamProfile',
  diameter: 'editorParamDiameter',
  bore: 'editorParamBore',
  outerDiameter: 'editorParamOuterDiameter',
  ballCount: 'editorParamBallCount',
  ballDiameter: 'editorParamBallDiameter',
  module: 'editorParamModule',
  teeth: 'editorParamTeeth',
  pressureAngle: 'editorParamPressureAngle',
  faceWidth: 'editorParamFaceWidth',
  keywayWidth: 'editorParamKeywayWidth',
  keywayDepth: 'editorParamKeywayDepth',
  helixAngle: 'editorParamHelixAngle',
  samplesPerFlank: 'editorParamSamplesPerFlank',
  rollerDiameter: 'editorParamRollerDiameter',
  thickness: 'editorParamThickness',
  size: 'editorParamSize',
  chamfer: 'editorParamChamfer',
  capStart: 'editorParamCapStart',
  capEnd: 'editorParamCapEnd',
  pitch: 'editorParamPitch',
  threadLength: 'editorParamThreadLength',
  acrossFlats: 'editorParamAcrossFlats',
  nutHeight: 'editorParamNutHeight',
  washerInner: 'editorParamWasherInner',
  washerOuter: 'editorParamWasherOuter',
  washerThickness: 'editorParamWasherThickness',
  segmentsPerTurn: 'editorParamSegmentsPerTurn',
}

const SLIDER_PARAM_KEYS = new Set(['uSegments', 'vSegments', 'radialSegments', 'heightSegments'])

const OPTIONAL_FASTENER_DIMENSION_KEYS = new Set([
  'acrossFlats',
  'nutHeight',
  'washerInner',
  'washerOuter',
  'washerThickness',
])

/** 可选紧固件尺寸未落库时，按直径对应的 ISO 标准值显示，避免表单出现空值或 0。 */
function fastenerParamFallback(
  geometry: EditableGeometry | ModelGeometry,
  key: string,
  fallback: number,
): number {
  if (
    !OPTIONAL_FASTENER_DIMENSION_KEYS.has(key) ||
    geometry.kind !== 'procedural' ||
    geometry.shape !== 'threadedFastener'
  ) {
    return fallback
  }
  const dimensions = fastenerPlanFromGeometry(geometry).dimensions as unknown as Record<
    string,
    number
  >
  const value = dimensions[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

const PROFILE_LABEL_KEYS: Record<
  RevolutionProfile,
  keyof ReturnType<typeof useWebPreferences>['messages']
> = {
  vase: 'editorSurfaceProfileVase',
  lampshade: 'editorSurfaceProfileLampshade',
  bowl: 'editorSurfaceProfileBowl',
}

const PART_TYPE_LABEL_KEYS: Record<
  FastenerPartType,
  keyof ReturnType<typeof useWebPreferences>['messages']
> = {
  bolt: 'editorPartTypeBolt',
  screw: 'editorPartTypeScrew',
  setScrew: 'editorPartTypeSetScrew',
  stud: 'editorPartTypeStud',
  nut: 'editorPartTypeNut',
  washer: 'editorPartTypeWasher',
}

const HEAD_TYPE_LABEL_KEYS: Record<
  FastenerHeadType,
  keyof ReturnType<typeof useWebPreferences>['messages']
> = {
  hex: 'editorHeadTypeHex',
  socket: 'editorHeadTypeSocket',
  pan: 'editorHeadTypePan',
  countersunk: 'editorHeadTypeCountersunk',
  set: 'editorHeadTypeSet',
}

const THREAD_GRADE_LABEL_KEYS: Record<
  FastenerThreadGrade,
  keyof ReturnType<typeof useWebPreferences>['messages']
> = {
  L0: 'editorThreadGradeL0',
  L1: 'editorThreadGradeL1',
}

/** B2：紧固件参数显隐统一走 shared `visibleFastenerParamKeys`。 */
function EnvironmentForm({
  scene,
  environmentName,
}: {
  scene: Scene
  environmentName: string | null
}) {
  const { messages, locale } = useWebPreferences()
  const nameSeparator = /^(zh|ja)/.test(locale) ? '：' : ':'
  const setEnvironment = useEditorStore((state) => state.setEnvironment)
  const setRendering = useEditorStore((state) => state.setRendering)
  const postProcessing = useEditorRenderSettings((state) => state.postProcessing)
  const shadowType = useEditorRenderSettings((state) => state.shadowType)
  const shadowRadius = useEditorRenderSettings((state) => state.shadowRadius)
  const environmentIntensityOverride = useEditorRenderSettings(
    (state) => state.environmentIntensity,
  )
  const setPostProcessing = useEditorRenderSettings((state) => state.setPostProcessing)
  const setShadow = useEditorRenderSettings((state) => state.setShadow)
  const setEnvironmentIntensity = useEditorRenderSettings((state) => state.setEnvironmentIntensity)
  const environment = scene.environment
  const background = environment.background

  const patchBackground = (patch: Partial<SceneBackground>, record = false) => {
    setEnvironment({ ...environment, background: { ...background, ...patch } }, { record })
  }

  const patchEffect = (type: RenderProfilePostEffect['type'], patch: Record<string, unknown>) => {
    const effects = postProcessing.effects.map((effect) =>
      effect.type === type ? ({ ...effect, ...patch } as RenderProfilePostEffect) : effect,
    )
    setPostProcessing({ ...postProcessing, effects })
  }

  const toggleEffect = (type: RenderProfilePostEffect['type']) => {
    const existing = postProcessing.effects.find((effect) => effect.type === type)
    const effects = existing
      ? postProcessing.effects.map((effect) =>
          effect.type === type ? { ...effect, enabled: !effect.enabled } : effect,
        )
      : [...postProcessing.effects, createEffectDefaults(type)]
    effects.sort(
      (a, b) => RENDER_POST_EFFECT_ORDER.indexOf(a.type) - RENDER_POST_EFFECT_ORDER.indexOf(b.type),
    )
    setPostProcessing({ ...postProcessing, effects })
  }

  const effectFor = (type: RenderProfilePostEffect['type']) =>
    postProcessing.effects.find((effect) => effect.type === type)

  const shadowSettings = scene.rendering.shadows
  const walk = scene.rendering.walk ?? ({ mode: 'auto', start: null } as const)

  const patchWalk = (patch: Partial<SceneWalk>) => {
    setRendering({ ...scene.rendering, walk: { ...walk, ...patch } }, { record: true })
  }

  const saveWalkStart = () => {
    const view = readEditorView()
    if (!view) return
    patchWalk({ start: { position: view.position, target: view.target } })
  }

  // 漫游开关默认读取旧 auto 模式的实际检测结果；用户一旦拨动开关，
  // 就写死为 enabled / disabled，发布快照启用即可漫游、禁用则不可漫游。
  const walkScene = useMemo(() => expandLinkedInstances(scene).scene, [scene])
  const walkModelBoxes = useWalkModelBoxes(walkScene)
  const walkAutoAvailable = useMemo(
    () => hasWalkGround(buildWalkWorld(walkScene, walkModelBoxes)),
    [walkScene, walkModelBoxes],
  )
  const walkEnabled =
    walk.mode === 'enabled' ? true : walk.mode === 'disabled' ? false : walkAutoAvailable

  return (
    <>
      <div className="environment-name-row">
        <span className="environment-name-label">{messages.editorNodeName}</span>
        <span className="environment-name-sep">{nameSeparator}</span>
        <TruncatedText className="environment-name-value" text={environmentName ?? '—'} />
      </div>

      <section className="inspector-block is-open environment-background-block">
        <div className="inspector-block-body">
          <div className="field">
            <TruncatedText text={messages.editorEnvironmentBackgroundType} />
            <div className="environment-options">
              <button
                type="button"
                aria-pressed={background.type === 'color'}
                className={
                  background.type === 'color'
                    ? 'button button-sm environment-type-option is-active'
                    : 'button button-sm environment-type-option'
                }
                onClick={() => patchBackground({ type: 'color' }, true)}
              >
                {messages.editorEnvironmentSolid}
              </button>
              <button
                type="button"
                aria-pressed={background.type === 'gradient'}
                className={
                  background.type === 'gradient'
                    ? 'button button-sm environment-type-option is-active'
                    : 'button button-sm environment-type-option'
                }
                onClick={() => patchBackground({ type: 'gradient' }, true)}
              >
                {messages.editorEnvironmentGradient}
              </button>
            </div>
          </div>

          {background.type === 'gradient' ? (
            <div className="environment-grid">
              <label className="field">
                <TruncatedText text={messages.editorEnvironmentGradientFrom} />
                <input
                  type="color"
                  value={background.from}
                  onChange={(event) => patchBackground({ from: event.target.value })}
                />
              </label>
              <label className="field">
                <TruncatedText text={messages.editorEnvironmentGradientTo} />
                <input
                  type="color"
                  value={background.to}
                  onChange={(event) => patchBackground({ to: event.target.value })}
                />
              </label>
              <div className="field">
                <TruncatedText text={messages.editorEnvironmentGradientPreview} />
                <span
                  className="environment-gradient-preview"
                  style={{ background: `linear-gradient(${background.from}, ${background.to})` }}
                  aria-hidden="true"
                />
              </div>
            </div>
          ) : (
            <div className="environment-grid">
              <label className="field environment-color-field">
                <TruncatedText text={messages.editorEnvironmentBackground} />
                <input
                  type="color"
                  value={background.color}
                  onChange={(event) => patchBackground({ color: event.target.value })}
                />
              </label>
            </div>
          )}

          <div className="environment-grid">
            <NumberField
              label={messages.editorEnvironmentExposure}
              value={environment.exposure}
              step={0.05}
              min={0.1}
              max={5}
              onChange={(exposure) =>
                setEnvironment({ ...environment, exposure }, { record: false })
              }
            />
            <div className="field">
              <TruncatedText text={messages.editorEnvironmentToneMapping} />
              <SelectField
                ariaLabel={messages.editorEnvironmentToneMapping}
                value={environment.toneMapping}
                options={TONE_MAPPINGS.map((value) => ({ value, label: value }))}
                onChange={(value) =>
                  setEnvironment(
                    { ...environment, toneMapping: value as Scene['environment']['toneMapping'] },
                    { record: true },
                  )
                }
              />
            </div>
          </div>

          <div className="environment-grid">
            <NumberField
              label={messages.editorRenderEnvironmentIntensity}
              value={environmentIntensityOverride ?? 1}
              step={0.05}
              min={0}
              max={4}
              onChange={(value) => setEnvironmentIntensity(value)}
            />
            <button
              type="button"
              className="button button-ghost button-sm"
              disabled={environmentIntensityOverride === null}
              onClick={() => setEnvironmentIntensity(null)}
            >
              {messages.editorRenderEnvironmentFollow}
            </button>
          </div>
        </div>
      </section>

      <InspectorBlock title={messages.editorLightGroundColor}>
        <label className="field environment-color-field">
          <TruncatedText text={messages.editorLightGroundColor} />
          <input
            type="color"
            value={scene.rendering.ground.color}
            onChange={(event) =>
              setRendering(
                {
                  ...scene.rendering,
                  ground: { ...scene.rendering.ground, color: event.target.value },
                },
                { record: false },
              )
            }
          />
        </label>
      </InspectorBlock>

      <InspectorBlock
        title={messages.editorRenderShadows}
        action={
          <button
            type="button"
            role="switch"
            aria-checked={shadowSettings.enabled}
            aria-label={messages.editorRenderShadows}
            title={messages.editorRenderShadows}
            className="snap-switch"
            onClick={() =>
              setRendering(
                {
                  ...scene.rendering,
                  shadows: { ...shadowSettings, enabled: !shadowSettings.enabled },
                },
                { record: true },
              )
            }
          >
            <span className="snap-switch-knob" aria-hidden="true" />
          </button>
        }
      >
        <fieldset className="environment-subfields" disabled={!shadowSettings.enabled}>
          <div className="environment-grid">
            <div className="field">
              <TruncatedText text={messages.editorRenderShadowMapSize} />
              <SelectField
                ariaLabel={messages.editorRenderShadowMapSize}
                value={String(shadowSettings.mapSize)}
                options={(['1024', '2048', '4096'] as const).map((value) => ({
                  value,
                  label: value,
                }))}
                onChange={(value) =>
                  setRendering(
                    {
                      ...scene.rendering,
                      shadows: {
                        ...shadowSettings,
                        mapSize: Number(value) as typeof shadowSettings.mapSize,
                      },
                    },
                    { record: true },
                  )
                }
              />
            </div>
            <div className="field">
              <TruncatedText text={messages.editorRenderShadowType} />
              <SelectField
                ariaLabel={messages.editorRenderShadowType}
                value={shadowType}
                options={[
                  { value: 'pcfsoft', label: 'PCFSoft' },
                  { value: 'vsm', label: 'VSM' },
                ]}
                onChange={(value) => setShadow(value === 'vsm' ? 'vsm' : 'pcfsoft', shadowRadius)}
              />
            </div>
            <NumberField
              label={messages.editorRenderShadowRadius}
              value={shadowRadius}
              step={0.5}
              min={0}
              max={50}
              onChange={(value) => setShadow(shadowType, value)}
            />
          </div>
          {shadowType === 'vsm' && (
            <p className="inspector-render-hint">{messages.editorRenderShadowVsmHint}</p>
          )}
        </fieldset>
      </InspectorBlock>

      <InspectorBlock
        title={messages.editorWalkMode}
        action={
          <button
            type="button"
            role="switch"
            aria-checked={walkEnabled}
            aria-label={messages.editorWalkAvailability}
            title={messages.editorWalkAvailability}
            className="snap-switch"
            onClick={() => patchWalk({ mode: walkEnabled ? 'disabled' : 'enabled' })}
          >
            <span className="snap-switch-knob" aria-hidden="true" />
          </button>
        }
      >
        <div className="field">
          <TruncatedText text={messages.editorWalkStart} />
          <p className="inspector-render-hint">
            {walk.start
              ? walk.start.position.map((value) => value.toFixed(2)).join(' / ')
              : messages.editorWalkStartAuto}
          </p>
          <div className="environment-walk-actions">
            <button type="button" className="button button-ghost button-sm" onClick={saveWalkStart}>
              {messages.editorWalkStartUseCamera}
            </button>
            <button
              type="button"
              className="button button-ghost button-sm"
              disabled={!walk.start}
              onClick={() => patchWalk({ start: null })}
            >
              {messages.editorWalkStartClear}
            </button>
          </div>
        </div>
      </InspectorBlock>

      <InspectorBlock
        title={messages.editorRenderPost}
        hint={messages.editorRenderPostScopeHint}
        defaultOpen={true}
        action={
          <button
            type="button"
            role="switch"
            aria-checked={postProcessing.enabled}
            aria-label={messages.editorRenderPostEnabled}
            title={messages.editorRenderPostEnabled}
            className="snap-switch"
            onClick={() =>
              setPostProcessing({ ...postProcessing, enabled: !postProcessing.enabled })
            }
          >
            <span className="snap-switch-knob" aria-hidden="true" />
          </button>
        }
      >
        <div className="field">
          <TruncatedText text={messages.editorRenderPostQuality} />
          <SelectField
            ariaLabel={messages.editorRenderPostQuality}
            disabled={!postProcessing.enabled}
            value={postProcessing.quality}
            options={[
              { value: 'low', label: messages.editorRenderQualityLow },
              { value: 'medium', label: messages.editorRenderQualityMedium },
              { value: 'high', label: messages.editorRenderQualityHigh },
            ]}
            onChange={(value) =>
              setPostProcessing({
                ...postProcessing,
                quality: value as typeof postProcessing.quality,
              })
            }
          />
        </div>

        <fieldset className="environment-subfields" disabled={!postProcessing.enabled}>
          <div className="inspector-post-effects">
            {POST_EFFECTS.map(({ type, labelKey }) => {
              const effect = effectFor(type)
              return (
                <div className="inspector-post-effect" key={type}>
                  <TriStateCheck
                    label={messages[labelKey]}
                    checked={effect?.enabled === true}
                    onChange={() => toggleEffect(type)}
                  />
                  {effect?.enabled && (
                    <EffectParams
                      effect={effect}
                      onPatch={(patch) => patchEffect(type, patch)}
                      messages={messages}
                    />
                  )}
                </div>
              )
            })}
          </div>
        </fieldset>
      </InspectorBlock>
    </>
  )
}

const POST_EFFECTS: Array<{
  type: RenderProfilePostEffect['type']
  labelKey:
    | 'editorRenderPostBloom'
    | 'editorRenderPostSsao'
    | 'editorRenderPostDof'
    | 'editorRenderPostVignette'
    | 'editorRenderPostSmaa'
}> = [
  { type: 'bloom', labelKey: 'editorRenderPostBloom' },
  { type: 'ssao', labelKey: 'editorRenderPostSsao' },
  { type: 'dof', labelKey: 'editorRenderPostDof' },
  { type: 'vignette', labelKey: 'editorRenderPostVignette' },
  { type: 'smaa', labelKey: 'editorRenderPostSmaa' },
]

function createEffectDefaults(type: RenderProfilePostEffect['type']): RenderProfilePostEffect {
  if (type === 'bloom') {
    return {
      type,
      enabled: true,
      intensity: 0.6,
      luminanceThreshold: 0.8,
      luminanceSmoothing: 0.2,
    }
  }
  if (type === 'ssao') return { type, enabled: true, radius: 0.4, intensity: 1 }
  if (type === 'dof') {
    return { type, enabled: true, focusDistance: 0.02, focalLength: 0.05, bokehScale: 2 }
  }
  if (type === 'vignette') return { type, enabled: true, offset: 0.3, darkness: 0.6 }
  return { type: 'smaa', enabled: true }
}

function EffectParams({
  effect,
  onPatch,
  messages,
}: {
  effect: RenderProfilePostEffect
  onPatch: (patch: Record<string, unknown>) => void
  messages: ReturnType<typeof useWebPreferences>['messages']
}) {
  if (effect.type === 'smaa') return null

  if (effect.type === 'bloom') {
    return (
      <div className="param-grid equal-3">
        <NumberField
          label={messages.editorRenderPostIntensity}
          value={effect.intensity}
          step={0.05}
          min={0}
          max={10}
          onChange={(value) => onPatch({ intensity: value })}
        />
        <NumberField
          label={messages.editorRenderPostThreshold}
          value={effect.luminanceThreshold}
          step={0.05}
          min={0}
          max={1}
          onChange={(value) => onPatch({ luminanceThreshold: value })}
        />
        <NumberField
          label={messages.editorRenderPostRadius}
          value={effect.luminanceSmoothing}
          step={0.05}
          min={0}
          max={1}
          onChange={(value) => onPatch({ luminanceSmoothing: value })}
        />
      </div>
    )
  }

  if (effect.type === 'ssao') {
    return (
      <div className="param-grid equal-3">
        <NumberField
          label={messages.editorRenderPostRadius}
          value={effect.radius}
          step={0.05}
          min={0}
          max={10}
          onChange={(value) => onPatch({ radius: value })}
        />
        <NumberField
          label={messages.editorRenderPostIntensity}
          value={effect.intensity}
          step={0.05}
          min={0}
          max={10}
          onChange={(value) => onPatch({ intensity: value })}
        />
      </div>
    )
  }

  if (effect.type === 'dof') {
    return (
      <div className="param-grid equal-3">
        <NumberField
          label={messages.editorRenderPostFocus}
          value={effect.focusDistance}
          step={0.005}
          min={0}
          max={1}
          onChange={(value) => onPatch({ focusDistance: value })}
        />
        <NumberField
          label={messages.editorRenderPostAperture}
          value={effect.focalLength}
          step={0.005}
          min={0}
          max={1}
          onChange={(value) => onPatch({ focalLength: value })}
        />
        <NumberField
          label={messages.editorRenderPostRadius}
          value={effect.bokehScale}
          step={0.1}
          min={0}
          max={10}
          onChange={(value) => onPatch({ bokehScale: value })}
        />
      </div>
    )
  }

  return (
    <div className="param-grid equal-3">
      <NumberField
        label={messages.editorRenderPostThreshold}
        value={effect.offset}
        step={0.05}
        min={0}
        max={1}
        onChange={(value) => onPatch({ offset: value })}
      />
      <NumberField
        label={messages.editorRenderPostDarkness}
        value={effect.darkness}
        step={0.05}
        min={0}
        max={1}
        onChange={(value) => onPatch({ darkness: value })}
      />
    </div>
  )
}

function MultiNodeInspector({
  scene,
  nodes,
  primaryId,
  materials,
  projectId,
  projectType,
  environments,
  isGuest,
  onAssetCreated,
  onCollapse,
}: {
  scene: Scene
  nodes: SceneNode[]
  primaryId: string | null
  materials: PublicMaterial[]
  projectId?: string | null
  projectType?: PublicProjectType | null
  environments?: readonly PublicEnvironment[]
  isGuest?: boolean
  onAssetCreated?: (asset: AssetPresetView) => void
  onCollapse?: () => void
}) {
  const { messages } = useWebPreferences()
  const displayFactor = displayFactorOf(projectType)
  const patchNodes = useEditorStore((state) => state.patchNodes)
  const setLockedMany = useEditorStore((state) => state.setLockedMany)
  const removeNodes = useEditorStore((state) => state.removeNodes)
  const updateNodeMaterials = useEditorStore((state) => state.updateNodeMaterials)
  const upsertMaterial = useEditorStore((state) => state.upsertMaterial)
  const setMaterialRef = useEditorStore((state) => state.setMaterialRef)
  const removeMaterial = useEditorStore((state) => state.removeMaterial)
  const beginInteraction = useEditorStore((state) => state.beginInteraction)
  const endInteraction = useEditorStore((state) => state.endInteraction)

  const ids = useMemo(() => nodes.map((node) => node.id), [nodes])
  const selectedKey = ids.join('|')
  const commonName = aggregateString(nodes.map((node) => node.name))
  const [name, setNameValue] = useState(commonName.value ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [pendingMaterialDelete, setPendingMaterialDelete] = useState('')

  useEffect(() => {
    setNameValue(commonName.value ?? '')
  }, [selectedKey, commonName.value, commonName.mixed])

  const meshNodes = nodes.filter(
    (node): node is Extract<SceneNode, { type: 'mesh' }> => node.type === 'mesh',
  )
  const lightNodes = nodes.filter(
    (node): node is Extract<SceneNode, { type: 'light' }> => node.type === 'light',
  )
  const cameraNodes = nodes.filter(
    (node): node is Extract<SceneNode, { type: 'camera' }> => node.type === 'camera',
  )
  const allMeshes = meshNodes.length === nodes.length
  const allSweeps = allMeshes && meshNodes.every((node) => isSweepGeometry(node.geometry))
  const sameMeshShape =
    allMeshes &&
    meshNodes.every((node) => !isModelGeometry(node.geometry) && !isSweepGeometry(node.geometry)) &&
    new Set(meshNodes.map((node) => ('shape' in node.geometry ? node.geometry.shape : null)))
      .size === 1
  const firstMeshGeometry = meshNodes[0]?.geometry
  const shape =
    sameMeshShape && firstMeshGeometry && !isModelGeometry(firstMeshGeometry)
      ? firstMeshGeometry.shape
      : null
  const sameLightKind =
    lightNodes.length === nodes.length &&
    new Set(lightNodes.map((node) => node.light.kind)).size === 1
  const sameCameraKind =
    cameraNodes.length === nodes.length &&
    new Set(cameraNodes.map((node) => node.camera.kind)).size === 1

  const selectedMaterials = meshNodes.flatMap((node) =>
    node.materialId && scene.materials[node.materialId] ? [scene.materials[node.materialId]] : [],
  )
  const material = selectedMaterials[0] ?? null
  const selectedMaterialIds = [
    ...new Set(meshNodes.flatMap((node) => (node.materialId ? [node.materialId] : []))),
  ]
  const sharedMaterialId = selectedMaterialIds.length === 1 ? selectedMaterialIds[0] : null
  const materialMixed = selectedMaterialIds.length > 1
  const defaultMaterialId =
    Object.entries(scene.materials).find(([, item]) => item.sourceMaterialId === null)?.[0] ?? null
  const selectedMaterialKey = selectedMaterialIds.join('|')
  const sceneMaterialOptionSet = useMemo(
    () => buildSceneMaterialOptionSet(scene, messages.editorMaterialUsageCount),
    [scene, messages.editorMaterialUsageCount],
  )
  const materialThumbnails = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of materials) {
      const url = item.thumbnailUrl ? storageUrl(item.thumbnailUrl) : null
      if (url) map.set(item.id, url)
    }
    return map
  }, [materials])
  const materialOptions = useMemo(
    () =>
      withMaterialThumbnails(
        scene,
        materialThumbnails,
        pinSceneMaterialOptions(
          scene,
          sceneMaterialOptionSet,
          selectedMaterialKey ? selectedMaterialKey.split('|') : [],
          materialMixed ? messages.editorMixedValue : messages.editorDefaultMaterial,
          messages.editorMaterialUsageCount,
        ),
      ),
    [
      scene,
      sceneMaterialOptionSet,
      selectedMaterialKey,
      materialMixed,
      materialThumbnails,
      messages.editorMixedValue,
      messages.editorDefaultMaterial,
      messages.editorMaterialUsageCount,
    ],
  )

  const textureOptions: TextureOption[] = []
  const seenPaths = new Set<string>()
  for (const item of materials) {
    for (const channel of TEXTURE_CHANNELS) {
      const path = item.params[channel]
      if (path && !seenPaths.has(path)) {
        seenPaths.add(path)
        textureOptions.push({ path, label: item.name })
      }
    }
  }

  const uploadTexture =
    projectId && !isGuest
      ? async (file: File) => (await uploadEditorTexture(projectId, file)).path
      : undefined

  const assignNewMaterial = (source: SceneMaterial) => {
    const id = createSceneId('mat')
    beginInteraction()
    upsertMaterial(id, source, { record: false })
    for (const mesh of meshNodes) setMaterialRef(mesh.id, id, { record: false })
    endInteraction()
  }

  const duplicateMaterial = () => {
    if (!material) return
    assignNewMaterial({
      ...material,
      name: `${material.name} ${messages.editorCopySuffix}`.slice(0, 80),
    })
  }

  const createMaterialFromTemplate = (template: PublicMaterial) => {
    assignNewMaterial({
      ...cloneMaterialParams(template.params),
      name: `${template.name} ${messages.editorCopySuffix}`.slice(0, 80),
      sourceMaterialId: null,
    })
  }

  const position = aggregateVector(nodes.map((node) => node.transform.position))
  const rotation = aggregateVector(nodes.map((node) => rotationDegrees(node.transform.rotation)))
  const scale = aggregateVector(nodes.map((node) => node.transform.scale))
  const visibleCount = nodes.filter((node) => node.visible).length
  const lockedCount = nodes.filter((node) => node.locked).length
  const meshCastShadow = aggregateBoolean(meshNodes.map((node) => node.castShadow))
  const meshReceiveShadow = aggregateBoolean(meshNodes.map((node) => node.receiveShadow))

  const updateTransform = (
    key: 'position' | 'rotation' | 'scale',
    next: [number, number, number] | [number, number, number, number],
  ) => {
    patchNodes(ids, (node) => ({ ...node, transform: { ...node.transform, [key]: next } }), {
      record: false,
    })
  }

  const updateTransformAxis = (key: 'position' | 'scale', index: number, next: number) => {
    patchNodes(
      ids,
      (node) => {
        const value = [...node.transform[key]] as [number, number, number]
        value[index] = next
        return { ...node, transform: { ...node.transform, [key]: value } }
      },
      { record: false },
    )
  }

  const commitName = () => {
    const value = name.trim()
    if (value && value !== commonName.value) {
      patchNodes(ids, (node) => ({ ...node, name: value }))
    } else {
      setNameValue(commonName.value ?? '')
    }
  }

  // 紧固件参数显隐必须先于 geometryFields 计算，filter 回调会同步读取该集合。
  const fastenerValues =
    shape === 'threadedFastener'
      ? meshNodes.map((node) =>
          !isModelGeometry(node.geometry) && node.geometry.shape === 'threadedFastener'
            ? {
                partType: node.geometry.partType,
                headType: node.geometry.headType,
                threadGrade: node.geometry.threadGrade,
              }
            : null,
        )
      : []
  const commonFastener =
    fastenerValues.length > 0 &&
    fastenerValues.every(
      (value) => value !== null && JSON.stringify(value) === JSON.stringify(fastenerValues[0]),
    )
      ? fastenerValues[0]
      : null
  const fastenerVisibleKeys = visibleFastenerParamKeys(
    commonFastener?.partType ?? null,
    commonFastener?.headType ?? null,
  )

  const geometryParams =
    sameMeshShape &&
    shape &&
    firstMeshGeometry &&
    !isModelGeometry(firstMeshGeometry) &&
    !isSweepGeometry(firstMeshGeometry)
      ? (firstMeshGeometry.params as Record<string, number>)
      : null
  const geometryFields =
    shape && geometryParams
      ? (getGeometryDefinition(shape)?.params ?? [])
          .filter(
            (param) =>
              !param.hidden && (!fastenerVisibleKeys || fastenerVisibleKeys.has(param.key)),
          )
          .map((param) => {
            const aggregate = aggregateNumber(
              meshNodes.map((node) => {
                if (isModelGeometry(node.geometry) || isSweepGeometry(node.geometry)) {
                  return param.default
                }
                const params = node.geometry.params as Record<string, number>
                return (
                  params[param.key] ??
                  fastenerParamFallback(node.geometry, param.key, param.default)
                )
              }),
            )
            return { ...param, ...aggregate }
          })
      : []
  const geometryResetEnabled = meshNodes.some(
    (node) => !isModelGeometry(node.geometry) && isGeometryResettable(node.geometry),
  )

  const revolutionProfiles =
    shape === 'surfaceOfRevolution'
      ? meshNodes.map((node) =>
          !isModelGeometry(node.geometry) && node.geometry.shape === 'surfaceOfRevolution'
            ? node.geometry.profile
            : null,
        )
      : []
  const commonRevolutionProfile =
    revolutionProfiles.length > 0 &&
    revolutionProfiles.every((profile) => profile === revolutionProfiles[0])
      ? revolutionProfiles[0]
      : null

  // 批量设置父级：候选组必须对所有选中节点都可挂载，避免只改成功一部分。
  const selectedIdSet = new Set(ids)
  const parentCandidates = scene.nodes.filter(
    (item) =>
      item.type === 'group' &&
      !selectedIdSet.has(item.id) &&
      ids.every((id) => canReparent(scene, id, item.id)),
  )
  const commonParentId = nodes.every((node) => node.parentId === (nodes[0].parentId ?? null))
    ? (nodes[0].parentId ?? '')
    : '__mixed__'
  const setParentForSelection = (parentId: string | null) => {
    patchNodes(ids, (node) =>
      !node.locked && canReparent(scene, node.id, parentId) ? { ...node, parentId } : node,
    )
  }

  const collapseButton = onCollapse ? (
    <button
      type="button"
      className="icon-button tiny panel-collapse"
      title={messages.editorCollapse}
      aria-label={messages.editorCollapse}
      onClick={onCollapse}
    >
      <ChevronRight size={14} aria-hidden="true" />
    </button>
  ) : null
  const deleteLabel = formatWebMessage(messages.editorDeleteSelection, {
    count: nodes.length,
  })

  return (
    <section className="editor-inspector">
      <header className="editor-panel-head">
        <h2 title={messages.editorInspector}>
          <span className="panel-title-full">{messages.editorInspector}</span>
          <span className="panel-title-short">{messages.editorInspectorShort}</span>
        </h2>
        <div className="inspector-actions">
          <SaveAsAssetButton
            scene={scene}
            rootId={primaryId}
            projectId={projectId}
            projectType={projectType}
            environments={environments}
            isGuest={isGuest}
            onCreated={onAssetCreated}
          />
          <button
            type="button"
            className="icon-button tiny danger"
            title={deleteLabel}
            aria-label={deleteLabel}
            onClick={() => setConfirmDelete(true)}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
          {collapseButton}
        </div>
      </header>

      <div className="inspector-body">
        <div className="multi-selection-summary" role="status">
          <strong>
            {formatWebMessage(messages.editorSelectionCount, { count: nodes.length })}
          </strong>
          <span>{messages.editorMultiEditHint}</span>
        </div>

        <div className="inspector-name-row">
          <label className="field">
            <TruncatedText text={messages.editorNodeName} />
            <input
              value={name}
              maxLength={120}
              placeholder={commonName.mixed ? messages.editorMixedValue : undefined}
              onChange={(event) => setNameValue(event.target.value)}
              onBlur={commitName}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitName()
              }}
            />
          </label>

          <div className="field inline">
            <TruncatedText text={messages.editorParent} />
            <SelectField
              ariaLabel={messages.editorParent}
              value={commonParentId}
              placeholder={commonParentId === '__mixed__' ? messages.editorMixedValue : undefined}
              onChange={(next) => setParentForSelection(next === '' ? null : next)}
              options={[{ value: '', label: '—' }, ...buildParentOptions(scene, parentCandidates)]}
            />
          </div>
        </div>

        <div className="inspector-row">
          <TriStateCheck
            label={messages.editorNodeVisible}
            checked={visibleCount === nodes.length}
            mixed={visibleCount > 0 && visibleCount < nodes.length}
            onChange={(next) => patchNodes(ids, (node) => ({ ...node, visible: next }))}
          />
          <TriStateCheck
            label={messages.editorNodeLocked}
            checked={lockedCount === nodes.length}
            mixed={lockedCount > 0 && lockedCount < nodes.length}
            onChange={(next) => setLockedMany(ids, next)}
          />
        </div>
        {lockedCount > 0 && <div className="alert alert-info">{messages.editorLockedHint}</div>}

        <InspectorBlock title={messages.editorTransform}>
          <VectorField
            layout="rows"
            label={`${messages.editorPosition} (${displayUnitOf(projectType)})`}
            value={
              position.value.map((item) => roundLength(item * displayFactor)) as [
                number,
                number,
                number,
              ]
            }
            mixed={position.mixed}
            step={0.01 * displayFactor}
            onAxisChange={(index, next) =>
              updateTransformAxis('position', index, roundLength(next / displayFactor))
            }
            onChange={(next) =>
              updateTransform(
                'position',
                next.map((item) => roundLength(item / displayFactor)) as [number, number, number],
              )
            }
          />
          <EulerField
            layout="rows"
            label={`${messages.editorRotation}°`}
            rotation={nodes[0].transform.rotation}
            mixed={rotation.mixed}
            onChange={(next) => updateTransform('rotation', next)}
          />
          <VectorField
            layout="rows"
            label={messages.editorScale}
            value={scale.value}
            mixed={scale.mixed}
            step={0.05}
            min={0.001}
            onAxisChange={(index, next) =>
              updateTransformAxis('scale', index, Math.max(0.001, next))
            }
            onChange={(next) =>
              updateTransform(
                'scale',
                next.map((item) => Math.max(0.001, item)) as [number, number, number],
              )
            }
          />
        </InspectorBlock>
        {shape && geometryFields.length > 0 && (
          <InspectorBlock
            title={
              <>
                {messages.editorGeometry} (<span className="block-title-code">{shape}</span>)
              </>
            }
            action={
              <button
                type="button"
                className="icon-button tiny"
                title={messages.editorRestoreDefaults}
                aria-label={messages.editorRestoreDefaults}
                disabled={!geometryResetEnabled}
                onClick={() =>
                  patchNodes(ids, (node) => {
                    if (
                      node.type !== 'mesh' ||
                      isModelGeometry(node.geometry) ||
                      isSweepGeometry(node.geometry) ||
                      node.geometry.shape !== shape
                    ) {
                      return null
                    }
                    return { ...node, geometry: resetGeometryToDefaults(node.geometry) }
                  })
                }
              >
                <RotateCcw size={12} aria-hidden="true" />
              </button>
            }
          >
            <div className="param-grid">
              {geometryFields.map((field) => {
                const lengthField = DISPLAY_LENGTH_PARAM_KEYS.has(field.key)
                const factor = lengthField ? displayFactor : 1
                return (
                  <NumberField
                    key={field.key}
                    label={messages[PARAM_LABEL_KEYS[field.label]] ?? field.label}
                    value={roundLength(field.value * factor)}
                    step={field.step * factor}
                    min={field.min === undefined ? undefined : field.min * factor}
                    max={field.max === undefined ? undefined : field.max * factor}
                    integer={field.integer}
                    mixed={field.mixed}
                    slider={SLIDER_PARAM_KEYS.has(field.key)}
                    onChange={(next) => {
                      const stored = lengthField ? roundLength(next / factor) : next
                      patchNodes(
                        ids,
                        (node) => {
                          if (
                            node.type !== 'mesh' ||
                            isModelGeometry(node.geometry) ||
                            isSweepGeometry(node.geometry) ||
                            node.geometry.shape !== shape
                          ) {
                            return null
                          }
                          const params = node.geometry.params as Record<string, number>
                          const geometry = node.geometry as EditableGeometry
                          const nextParams = { ...params, [field.key]: stored }
                          const fitted =
                            field.key === 'width' ||
                            field.key === 'height' ||
                            field.key === 'leftAngle' ||
                            field.key === 'rightAngle' ||
                            field.key === 'radius' ||
                            field.key === 'arcAngle'
                              ? fitOpeningsAfterResize(geometry, nextParams)
                              : null
                          // 墙体/三角墙/梯形墙缩小后把洞口收进新范围，避免留下无法保存的非法草稿。
                          if (fitted) return { ...node, geometry: fitted }
                          return {
                            ...node,
                            geometry: {
                              ...geometry,
                              params: nextParams,
                            } as EditableGeometry,
                          }
                        },
                        { record: false },
                      )
                    }}
                  />
                )
              })}
              {(shape === 'wall' ||
                shape === 'wedge' ||
                shape === 'trapezoidWall' ||
                shape === 'cylinderWall') &&
                meshNodes.length === 1 &&
                hasWallOpenings(firstMeshGeometry) && (
                  <WallOpeningsEditor
                    geometry={firstMeshGeometry}
                    displayFactor={displayFactor}
                    onChange={(next, options) =>
                      patchNodes(
                        ids,
                        (node) => {
                          if (
                            node.type !== 'mesh' ||
                            isModelGeometry(node.geometry) ||
                            !hasWallOpenings(node.geometry)
                          ) {
                            return null
                          }
                          return { ...node, geometry: next }
                        },
                        options,
                      )
                    }
                  />
                )}
              {shape === 'surfaceOfRevolution' && commonRevolutionProfile && (
                <label className="field geometry-profile-field">
                  <TruncatedText text={messages.editorParamProfile} />
                  <SelectField
                    value={commonRevolutionProfile}
                    ariaLabel={messages.editorParamProfile}
                    options={REVOLUTION_PROFILES.map((profile) => ({
                      value: profile,
                      label: messages[PROFILE_LABEL_KEYS[profile]] ?? messages.editorParamProfile,
                    }))}
                    onChange={(value) => {
                      patchNodes(ids, (node) => {
                        if (
                          node.type !== 'mesh' ||
                          isModelGeometry(node.geometry) ||
                          node.geometry.shape !== 'surfaceOfRevolution'
                        ) {
                          return null
                        }
                        return {
                          ...node,
                          geometry: {
                            ...node.geometry,
                            profile: value as RevolutionProfile,
                          },
                        }
                      })
                    }}
                  />
                </label>
              )}
              {shape === 'threadedFastener' && commonFastener && (
                <>
                  <label className="field geometry-profile-field">
                    <TruncatedText text={messages.editorParamPartType} />
                    <SelectField
                      value={commonFastener.partType}
                      ariaLabel={messages.editorParamPartType}
                      options={FASTENER_PART_TYPES.map((partType) => ({
                        value: partType,
                        label:
                          messages[PART_TYPE_LABEL_KEYS[partType]] ?? messages.editorParamPartType,
                      }))}
                      onChange={(value) => {
                        patchNodes(ids, (node) => {
                          if (
                            node.type !== 'mesh' ||
                            isModelGeometry(node.geometry) ||
                            node.geometry.shape !== 'threadedFastener'
                          ) {
                            return null
                          }
                          return {
                            ...node,
                            geometry: {
                              ...node.geometry,
                              partType: value as FastenerPartType,
                              headType:
                                value === 'setScrew'
                                  ? 'set'
                                  : node.geometry.partType === 'setScrew' &&
                                      node.geometry.headType === 'set'
                                    ? 'hex'
                                    : node.geometry.headType,
                            },
                          }
                        })
                      }}
                    />
                  </label>
                  {(commonFastener.partType === 'bolt' || commonFastener.partType === 'screw') && (
                    <label className="field geometry-profile-field">
                      <TruncatedText text={messages.editorParamHeadType} />
                      <SelectField
                        value={commonFastener.headType}
                        ariaLabel={messages.editorParamHeadType}
                        options={FASTENER_HEAD_TYPES.map((headType) => ({
                          value: headType,
                          label:
                            messages[HEAD_TYPE_LABEL_KEYS[headType]] ??
                            messages.editorParamHeadType,
                        }))}
                        onChange={(value) => {
                          patchNodes(ids, (node) => {
                            if (
                              node.type !== 'mesh' ||
                              isModelGeometry(node.geometry) ||
                              node.geometry.shape !== 'threadedFastener'
                            ) {
                              return null
                            }
                            return {
                              ...node,
                              geometry: {
                                ...node.geometry,
                                headType: value as FastenerHeadType,
                              },
                            }
                          })
                        }}
                      />
                    </label>
                  )}
                  {commonFastener.partType !== 'nut' && commonFastener.partType !== 'washer' && (
                    <label className="field geometry-profile-field">
                      <TruncatedText text={messages.editorParamThreadGrade} />
                      <SelectField
                        value={commonFastener.threadGrade}
                        ariaLabel={messages.editorParamThreadGrade}
                        options={FASTENER_THREAD_GRADES.map((grade) => ({
                          value: grade,
                          label:
                            messages[THREAD_GRADE_LABEL_KEYS[grade]] ??
                            messages.editorParamThreadGrade,
                        }))}
                        onChange={(value) => {
                          patchNodes(ids, (node) => {
                            if (
                              node.type !== 'mesh' ||
                              isModelGeometry(node.geometry) ||
                              node.geometry.shape !== 'threadedFastener'
                            ) {
                              return null
                            }
                            return {
                              ...node,
                              geometry: {
                                ...node.geometry,
                                threadGrade: value as FastenerThreadGrade,
                              },
                            }
                          })
                        }}
                      />
                    </label>
                  )}
                </>
              )}
            </div>
          </InspectorBlock>
        )}

        <SnapSettings />

        {allSweeps && (
          <InspectorBlock title={messages.editorSweep} defaultOpen={false}>
            <small className="field-hint">{messages.editorSweepMultiHint}</small>
          </InspectorBlock>
        )}

        {allMeshes && material && (
          <InspectorBlock title={messages.editorMaterial}>
            <MaterialFieldRow
              label={messages.editorMaterialCurrent}
              action={
                sharedMaterialId ? (
                  <button
                    type="button"
                    className="icon-button tiny danger"
                    title={messages.editorMaterialDelete}
                    aria-label={messages.editorMaterialDelete}
                    onClick={() => setPendingMaterialDelete(sharedMaterialId)}
                  >
                    <Trash2 size={12} aria-hidden="true" />
                  </button>
                ) : undefined
              }
            >
              <SelectField
                ariaLabel={messages.editorMaterialCurrent}
                value={sharedMaterialId ?? ''}
                onChange={(next) => {
                  if (materialMixed && !next) return
                  const targetId = next || defaultMaterialId || null
                  patchNodes(ids, (node) =>
                    node.type === 'mesh' ? { ...node, materialId: targetId } : null,
                  )
                }}
                options={materialOptions}
              />
            </MaterialFieldRow>
            <MaterialCreatePicker
              templates={materials}
              onDuplicate={duplicateMaterial}
              onCreate={createMaterialFromTemplate}
            />
            <MaterialFields
              materials={selectedMaterials}
              textureOptions={textureOptions}
              onUpload={uploadTexture}
              onPatch={(patch, record) =>
                updateNodeMaterials(ids, patch, record === undefined ? undefined : { record })
              }
            />
            <div className="inspector-row is-flags">
              <TriStateCheck
                label={messages.editorCastShadow}
                checked={meshCastShadow.value}
                mixed={meshCastShadow.mixed}
                onChange={(next) =>
                  patchNodes(ids, (node) =>
                    node.type === 'mesh' ? { ...node, castShadow: next } : null,
                  )
                }
              />
              <TriStateCheck
                label={messages.editorReceiveShadow}
                checked={meshReceiveShadow.value}
                mixed={meshReceiveShadow.mixed}
                onChange={(next) =>
                  patchNodes(ids, (node) =>
                    node.type === 'mesh' ? { ...node, receiveShadow: next } : null,
                  )
                }
              />
              <FlatShadingField
                materials={selectedMaterials}
                onPatch={(patch, record) =>
                  updateNodeMaterials(ids, patch, record === undefined ? undefined : { record })
                }
              />
            </div>
            <MaterialSideField
              materials={selectedMaterials}
              onPatch={(patch, record) =>
                updateNodeMaterials(ids, patch, record === undefined ? undefined : { record })
              }
            />
          </InspectorBlock>
        )}

        {sameLightKind && (
          <InspectorBlock title={messages.editorLight}>
            <div className="param-grid equal-3">
              {(() => {
                const colors = aggregateString(lightNodes.map((node) => node.light.color))
                return (
                  <label className="field">
                    <TruncatedText
                      text={
                        colors.mixed
                          ? `${messages.editorLightColor} · ${messages.editorMixedValue}`
                          : messages.editorLightColor
                      }
                    />
                    <input
                      type="color"
                      className={colors.mixed ? 'is-mixed' : undefined}
                      value={colors.value ?? '#ffffff'}
                      onChange={(event) =>
                        patchNodes(
                          ids,
                          (node) =>
                            node.type === 'light'
                              ? {
                                  ...node,
                                  light: { ...node.light, color: event.target.value },
                                }
                              : null,
                          { record: true },
                        )
                      }
                    />
                  </label>
                )
              })()}
              <NumberField
                label={messages.editorLightIntensity}
                value={aggregateNumber(lightNodes.map((node) => node.light.intensity)).value}
                mixed={aggregateNumber(lightNodes.map((node) => node.light.intensity)).mixed}
                step={0.1}
                min={0}
                max={50}
                onChange={(value) =>
                  patchNodes(
                    ids,
                    (node) =>
                      node.type === 'light'
                        ? { ...node, light: { ...node.light, intensity: value } }
                        : null,
                    { record: false },
                  )
                }
              />
            </div>
            <VectorField
              layout="rows"
              label={messages.editorLightTarget}
              value={aggregateVector(lightNodes.map((node) => node.light.target)).value}
              mixed={aggregateVector(lightNodes.map((node) => node.light.target)).mixed}
              onChange={(target) =>
                patchNodes(
                  ids,
                  (node) =>
                    node.type === 'light' ? { ...node, light: { ...node.light, target } } : null,
                  { record: false },
                )
              }
            />
            <TriStateCheck
              label={messages.editorCastShadow}
              checked={aggregateBoolean(lightNodes.map((node) => node.light.castShadow)).value}
              mixed={aggregateBoolean(lightNodes.map((node) => node.light.castShadow)).mixed}
              onChange={(next) =>
                patchNodes(
                  ids,
                  (node) =>
                    node.type === 'light'
                      ? { ...node, light: { ...node.light, castShadow: next } }
                      : null,
                  { record: true },
                )
              }
            />
          </InspectorBlock>
        )}

        {sameCameraKind && (
          <InspectorBlock title={messages.editorCamera}>
            <div className="param-grid equal-3">
              <NumberField
                label={messages.editorCameraFov}
                value={aggregateNumber(cameraNodes.map((node) => node.camera.fov)).value}
                mixed={aggregateNumber(cameraNodes.map((node) => node.camera.fov)).mixed}
                step={1}
                min={10}
                max={120}
                onChange={(value) =>
                  patchNodes(ids, (node) =>
                    node.type === 'camera'
                      ? { ...node, camera: { ...node.camera, fov: value } }
                      : null,
                  )
                }
              />
              <NumberField
                label={messages.editorCameraNear}
                value={aggregateNumber(cameraNodes.map((node) => node.camera.near)).value}
                mixed={aggregateNumber(cameraNodes.map((node) => node.camera.near)).mixed}
                step={0.01}
                min={0.001}
                onChange={(value) =>
                  patchNodes(ids, (node) =>
                    node.type === 'camera'
                      ? { ...node, camera: { ...node.camera, near: value } }
                      : null,
                  )
                }
              />
              <NumberField
                label={messages.editorCameraFar}
                value={aggregateNumber(cameraNodes.map((node) => node.camera.far)).value}
                mixed={aggregateNumber(cameraNodes.map((node) => node.camera.far)).mixed}
                step={1}
                min={0.1}
                onChange={(value) =>
                  patchNodes(ids, (node) =>
                    node.type === 'camera'
                      ? { ...node, camera: { ...node.camera, far: value } }
                      : null,
                  )
                }
              />
            </div>
            <VectorField
              layout="rows"
              label={messages.editorCameraTarget}
              value={aggregateVector(cameraNodes.map((node) => node.camera.target)).value}
              mixed={aggregateVector(cameraNodes.map((node) => node.camera.target)).mixed}
              onChange={(target) =>
                patchNodes(ids, (node) =>
                  node.type === 'camera' ? { ...node, camera: { ...node.camera, target } } : null,
                )
              }
            />
          </InspectorBlock>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={deleteLabel}
        message={messages.editorDeleteConfirm}
        confirmLabel={messages.editorDeleteNode}
        cancelLabel={messages.cancel}
        tone="danger"
        onConfirm={() => {
          removeNodes(ids)
          setConfirmDelete(false)
        }}
        onClose={() => setConfirmDelete(false)}
      />

      <ConfirmDialog
        open={pendingMaterialDelete !== ''}
        title={messages.editorMaterialDelete}
        message={messages.editorMaterialDeleteConfirm}
        confirmLabel={messages.editorMaterialDelete}
        cancelLabel={messages.cancel}
        tone="danger"
        onConfirm={() => {
          removeMaterial(pendingMaterialDelete)
          setPendingMaterialDelete('')
        }}
        onClose={() => setPendingMaterialDelete('')}
      />
    </section>
  )
}

const LIGHT_KIND_OPTIONS = [
  'ambient',
  'hemisphere',
  'directional',
  'point',
  'spot',
  'rectArea',
] as const

function aggregateBoolean(values: boolean[]): { value: boolean; mixed: boolean } {
  const first = values[0] ?? false
  return { value: first, mixed: values.some((value) => value !== first) }
}

export function InspectorPanel({
  scene,
  node,
  materials,
  environmentPresetName,
  projectId,
  projectType,
  environments,
  isGuest,
  onAssetCreated,
  onCollapse,
}: {
  scene: Scene
  node: SceneNode | null
  materials: PublicMaterial[]
  environmentPresetName?: string | null
  projectId?: string | null
  projectType?: PublicProjectType | null
  environments?: readonly PublicEnvironment[]
  isGuest?: boolean
  onAssetCreated?: (asset: AssetPresetView) => void
  onCollapse?: () => void
}) {
  const { messages } = useWebPreferences()
  const environmentSelected = useEditorStore((state) => state.environmentSelected)
  const displayFactor = displayFactorOf(projectType)
  const selectedIds = useEditorStore((state) => state.selectedIds)
  const primarySelectedId = useEditorStore((state) => state.selectedId)
  const selectedNodes = useMemo(() => getSelectedNodes(scene, selectedIds), [scene, selectedIds])
  const singleMaterialId = node?.type === 'mesh' ? node.materialId : null
  const sceneMaterialOptionSet = useMemo(
    () => buildSceneMaterialOptionSet(scene, messages.editorMaterialUsageCount),
    [scene, messages.editorMaterialUsageCount],
  )
  const singleMaterialThumbnails = useMemo(() => {
    const map = new Map<string, string>()
    for (const item of materials) {
      const url = item.thumbnailUrl ? storageUrl(item.thumbnailUrl) : null
      if (url) map.set(item.id, url)
    }
    return map
  }, [materials])
  const singleMaterialOptions = useMemo(
    () =>
      withMaterialThumbnails(
        scene,
        singleMaterialThumbnails,
        pinSceneMaterialOptions(
          scene,
          sceneMaterialOptionSet,
          singleMaterialId ? [singleMaterialId] : [],
          messages.editorDefaultMaterial,
          messages.editorMaterialUsageCount,
        ),
      ),
    [
      scene,
      sceneMaterialOptionSet,
      singleMaterialId,
      singleMaterialThumbnails,
      messages.editorDefaultMaterial,
      messages.editorMaterialUsageCount,
    ],
  )
  const setName = useEditorStore((state) => state.setName)
  const patchNode = useEditorStore((state) => state.patchNode)
  const setTransform = useEditorStore((state) => state.setTransform)
  const setLocked = useEditorStore((state) => state.setLocked)
  const setGeometry = useEditorStore((state) => state.setGeometry)
  const setMaterialRef = useEditorStore((state) => state.setMaterialRef)
  const setLight = useEditorStore((state) => state.setLight)
  const setCamera = useEditorStore((state) => state.setCamera)
  const setLookThrough = useEditorStore((state) => state.setLookThrough)
  const setActiveCamera = useEditorStore((state) => state.setActiveCamera)
  const lookThroughId = useEditorStore((state) => state.lookThroughId)
  const hemisphereGroundColors = useEditorRenderSettings((state) => state.hemisphereGroundColors)
  const setHemisphereGroundColor = useEditorRenderSettings(
    (state) => state.setHemisphereGroundColor,
  )
  const materialEnvMapIntensity = useEditorRenderSettings((state) => state.materialEnvMapIntensity)
  const setMaterialEnvMapIntensity = useEditorRenderSettings(
    (state) => state.setMaterialEnvMapIntensity,
  )
  const setParent = useEditorStore((state) => state.setParent)
  const removeNode = useEditorStore((state) => state.removeNode)
  const duplicateNode = useEditorStore((state) => state.duplicateNode)
  const ungroupNode = useEditorStore((state) => state.ungroupNode)
  const createLinkedInstance = useEditorStore((state) => state.createLinkedInstance)
  const unlinkInstance = useEditorStore((state) => state.unlinkInstance)
  const selectNode = useEditorStore((state) => state.select)
  const patchNodeMaterial = useEditorStore((state) => state.patchNodeMaterial)
  const upsertMaterial = useEditorStore((state) => state.upsertMaterial)
  const removeMaterial = useEditorStore((state) => state.removeMaterial)
  const beginInteraction = useEditorStore((state) => state.beginInteraction)
  const endInteraction = useEditorStore((state) => state.endInteraction)
  const motionPreview = useEditorPreviewStore((state) => state.motionPreview)
  const setMotionPreview = useEditorPreviewStore((state) => state.setMotionPreview)
  const explodeProgress = useEditorPreviewStore((state) => state.explodeProgress)
  const setExplodeProgress = useEditorPreviewStore((state) => state.setExplodeProgress)

  const [name, setNameValue] = useState(node?.name ?? '')
  // 切换选中对象时归零拆解预览，避免把上一个节点的进度带到新节点；预览不写场景。
  useEffect(() => {
    setExplodeProgress(0)
  }, [node?.id, setExplodeProgress])
  const [pendingMaterialDelete, setPendingMaterialDelete] = useState('')
  const [pendingDeleteId, setPendingDeleteId] = useState('')
  const [copiedCompositeId, setCopiedCompositeId] = useState('')
  useEffect(() => setNameValue(node?.name ?? ''), [node?.id, node?.name])

  const collapseButton = onCollapse ? (
    <button
      type="button"
      className="icon-button tiny panel-collapse"
      title={messages.editorCollapse}
      aria-label={messages.editorCollapse}
      onClick={onCollapse}
    >
      <ChevronRight size={14} aria-hidden="true" />
    </button>
  ) : null

  if (environmentSelected) {
    return (
      <section className="editor-inspector is-environment">
        <header className="editor-panel-head">
          <h2 title={messages.editorInspector}>
            <span className="panel-title-full">{messages.editorInspector}</span>
            <span className="panel-title-short">{messages.editorInspectorShort}</span>
          </h2>
          <div className="inspector-actions">{collapseButton}</div>
        </header>
        <div className="inspector-body">
          <EnvironmentForm scene={scene} environmentName={environmentPresetName ?? null} />
        </div>
      </section>
    )
  }

  if (selectedNodes.length > 1) {
    return (
      <MultiNodeInspector
        scene={scene}
        nodes={selectedNodes}
        primaryId={primarySelectedId}
        materials={materials}
        projectId={projectId}
        projectType={projectType}
        environments={environments}
        isGuest={isGuest}
        onAssetCreated={onAssetCreated}
        onCollapse={onCollapse}
      />
    )
  }

  if (!node) {
    return (
      <section className="editor-inspector">
        <header className="editor-panel-head">
          <h2 title={messages.editorInspector}>
            <span className="panel-title-full">{messages.editorInspector}</span>
            <span className="panel-title-short">{messages.editorInspectorShort}</span>
          </h2>
          {collapseButton}
        </header>
        <p className="editor-empty">{messages.editorNoSelection}</p>
      </section>
    )
  }

  const parentOptions = buildParentOptions(
    scene,
    scene.nodes.filter((item) => item.type === 'group' && canReparent(scene, node.id, item.id)),
  )

  const materialId = node.type === 'mesh' ? node.materialId : null
  const defaultMaterialId =
    Object.entries(scene.materials).find(
      ([, material]) => material.sourceMaterialId === null,
    )?.[0] ?? null
  const currentMaterial = materialId ? (scene.materials[materialId] ?? null) : null
  const wedgeParams =
    node.type === 'mesh' && !isModelGeometry(node.geometry) && node.geometry.shape === 'wedge'
      ? node.geometry.params
      : null
  const autoDoor = readAutoDoorConfig(node)
  const motion = readMotionConfig(node)
  const motionNodeCount = scene.nodes.filter((item) => readMotionConfig(item) !== null).length
  const explode = readExplodeConfig(node)
  const explodeChildren = scene.nodes.filter(
    (item) => item.parentId === node.id && (item.type === 'group' || item.type === 'mesh'),
  )
  const explodeReady = explodeChildren.length >= 2
  const explodeChildIds = new Set(explodeChildren.map((item) => item.id))
  const explodeKeyframeConflict = (scene.animation?.tracks ?? []).some(
    (track) => track.property === 'position' && explodeChildIds.has(track.nodeId),
  )

  // 素材库中所有可用贴图（七个通道去重），供 Inspector 贴图槽选择。
  const textureOptions: TextureOption[] = []
  const seenPaths = new Set<string>()
  for (const item of materials) {
    for (const channel of TEXTURE_CHANNELS) {
      const path = item.params[channel]
      if (path && !seenPaths.has(path)) {
        seenPaths.add(path)
        textureOptions.push({ path, label: item.name })
      }
    }
  }

  const uploadTexture =
    projectId && !isGuest
      ? async (file: File) => (await uploadEditorTexture(projectId, file)).path
      : undefined

  const assignNewMaterial = (source: SceneMaterial) => {
    const id = createSceneId('mat')
    beginInteraction()
    upsertMaterial(id, source, { record: false })
    setMaterialRef(node.id, id, { record: false })
    endInteraction()
  }

  const duplicateMaterial = () => {
    if (!materialId || !currentMaterial) return
    assignNewMaterial({
      ...currentMaterial,
      name: `${currentMaterial.name} ${messages.editorCopySuffix}`.slice(0, 80),
    })
  }

  const createMaterialFromTemplate = (template: PublicMaterial) => {
    assignNewMaterial({
      ...cloneMaterialParams(template.params),
      name: `${template.name} ${messages.editorCopySuffix}`.slice(0, 80),
      sourceMaterialId: null,
    })
  }

  const commitName = () => {
    const value = name.trim()
    if (value && value !== node.name) setName(node.id, value)
    else setNameValue(node.name)
  }

  const copyComposite = async () => {
    if (node.type !== 'group') return
    const result = buildCompositeAsset(scene, node.id, { resolveModelScope })
    if (!result.ok) return
    if (!(await copyToClipboard(result.json))) return
    setCopiedCompositeId(node.id)
    window.setTimeout(() => {
      setCopiedCompositeId((current) => (current === node.id ? '' : current))
    }, 1500)
  }

  const pathFitCandidates = scene.nodes.filter(
    (item) => item.parentId === node.id && (item.type === 'mesh' || item.type === 'group'),
  )

  const fitPathFromChildren = () => {
    if (motion?.type !== 'path') return
    const points = fitPathPoints(
      pathFitCandidates.map((item) => item.transform.position),
      motion.plane,
      motion.mode,
    )
    if (points.length < 2) return
    patchNode(node.id, { motion: { ...motion, points } })
  }

  const linked = isLinkedGroup(node)
  const linkedSource = linked ? getNode(scene, node.linkedSourceId) : null
  const linkedInstanceCount = scene.nodes.filter(
    (item) => isLinkedGroup(item) && item.linkedSourceId === node.id,
  ).length
  // 链接实例也允许再创建链接副本（链式引用）；嵌套与预算约束由 canLinkSource 统一裁决。
  const canCreateLinkedCopy = node.type === 'group' && !node.locked && canLinkSource(scene, node.id)

  return (
    <section className="editor-inspector">
      <header className="editor-panel-head">
        <h2 title={messages.editorInspector}>
          <span className="panel-title-full">{messages.editorInspector}</span>
          <span className="panel-title-short">{messages.editorInspectorShort}</span>
        </h2>
        <div className="inspector-toggles">
          {node.type === 'group' && (
            <button
              type="button"
              className="icon-button tiny"
              title={
                copiedCompositeId === node.id
                  ? messages.editorCompositeCopied
                  : messages.editorCompositeCopy
              }
              aria-label={messages.editorCompositeCopy}
              onClick={() => {
                void copyComposite()
              }}
            >
              {copiedCompositeId === node.id ? (
                <Check size={14} aria-hidden="true" />
              ) : (
                <ClipboardCopy size={14} aria-hidden="true" />
              )}
            </button>
          )}
          {node.type !== 'light' && node.type !== 'camera' && (
            <SaveAsAssetButton
              scene={scene}
              rootId={node.id}
              projectId={projectId}
              projectType={projectType}
              environments={environments}
              isGuest={isGuest}
              onCreated={onAssetCreated}
            />
          )}
          {node.type === 'group' && (
            <button
              type="button"
              className="icon-button tiny"
              title={messages.editorLinkInstance}
              aria-label={messages.editorLinkInstance}
              disabled={!canCreateLinkedCopy}
              onClick={() => createLinkedInstance(node.id)}
            >
              <Link2 size={14} aria-hidden="true" />
            </button>
          )}
          {linked && (
            <button
              type="button"
              className="icon-button tiny"
              title={messages.editorUnlinkInstance}
              aria-label={messages.editorUnlinkInstance}
              disabled={node.locked}
              onClick={() => unlinkInstance(node.id)}
            >
              <Unlink size={14} aria-hidden="true" />
            </button>
          )}
          {node.type === 'group' && !linked && (
            <button
              type="button"
              className="icon-button tiny"
              title={
                linkedInstanceCount > 0
                  ? messages.editorLinkedUngroupBlocked
                  : messages.editorUngroupSelection
              }
              aria-label={messages.editorUngroupSelection}
              disabled={linkedInstanceCount > 0}
              onClick={() => ungroupNode(node.id)}
            >
              <Ungroup size={14} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className="icon-button tiny"
            aria-pressed={node.visible}
            aria-label={messages.editorNodeVisible}
            title={messages.editorNodeVisible}
            onClick={() => patchNode(node.id, { visible: !node.visible })}
          >
            {node.visible ? (
              <Eye size={14} aria-hidden="true" />
            ) : (
              <EyeOff size={14} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="icon-button tiny"
            aria-pressed={node.locked}
            aria-label={messages.editorNodeLocked}
            title={messages.editorNodeLocked}
            onClick={() => setLocked(node.id, !node.locked)}
          >
            {node.locked ? (
              <Lock size={14} aria-hidden="true" />
            ) : (
              <Unlock size={14} aria-hidden="true" />
            )}
          </button>
        </div>
        <div className="inspector-actions">
          <button
            type="button"
            className="icon-button tiny"
            title={messages.editorDuplicateNode}
            aria-label={messages.editorDuplicateNode}
            onClick={() => duplicateNode(node.id)}
          >
            <Copy size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-button tiny danger"
            title={messages.editorDeleteNode}
            aria-label={messages.editorDeleteNode}
            onClick={() => setPendingDeleteId(node.id)}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
          {collapseButton}
        </div>
      </header>

      {node.locked && <div className="alert alert-info">{messages.editorLockedHint}</div>}
      {linked && (
        <div className="alert alert-info linked-source-bar">
          <span>{messages.editorLinkedFrom.replace('{name}', linkedSource?.name ?? '')}</span>
          <span className="linked-source-actions">
            <button
              type="button"
              className="button button-ghost button-sm"
              disabled={!linkedSource}
              onClick={() => linkedSource && selectNode(linkedSource.id)}
            >
              {messages.editorEditLinkedSource}
            </button>
            <button
              type="button"
              className="button button-ghost button-sm"
              disabled={node.locked}
              onClick={() => unlinkInstance(node.id)}
            >
              {messages.editorUnlinkInstance}
            </button>
          </span>
        </div>
      )}
      {!linked && linkedInstanceCount > 0 && (
        <div className="alert alert-info">
          {messages.editorLinkedInstancesCount.replace('{count}', String(linkedInstanceCount))}
        </div>
      )}

      <div className="inspector-body">
        <div className="inspector-name-row">
          <label className="field inline">
            <TruncatedText text={messages.editorNodeName} />
            <input
              value={name}
              maxLength={120}
              onChange={(event) => setNameValue(event.target.value)}
              onBlur={commitName}
              onKeyDown={(event) => {
                if (event.key === 'Enter') commitName()
              }}
            />
          </label>

          <div className="field inline">
            <TruncatedText text={messages.editorParent} />
            <SelectField
              ariaLabel={messages.editorParent}
              value={node.parentId ?? ''}
              onChange={(next) => setParent(node.id, next || null)}
              options={[{ value: '', label: '—' }, ...parentOptions]}
            />
          </div>
        </div>

        <InspectorBlock title={messages.editorTransform}>
          <VectorField
            layout="rows"
            label={`${messages.editorPosition} (${displayUnitOf(projectType)})`}
            value={
              node.transform.position.map((item) => roundLength(item * displayFactor)) as [
                number,
                number,
                number,
              ]
            }
            step={0.01 * displayFactor}
            onChange={(position) =>
              setTransform(
                node.id,
                {
                  ...node.transform,
                  position: position.map((item) => roundLength(item / displayFactor)) as [
                    number,
                    number,
                    number,
                  ],
                },
                { record: false },
              )
            }
          />
          <EulerField
            layout="rows"
            label={`${messages.editorRotation}°`}
            rotation={node.transform.rotation}
            onChange={(rotation) =>
              setTransform(node.id, { ...node.transform, rotation }, { record: false })
            }
          />
          <VectorField
            layout="rows"
            label={messages.editorScale}
            value={node.transform.scale}
            step={0.05}
            min={0.001}
            onChange={(scale) =>
              setTransform(
                node.id,
                {
                  ...node.transform,
                  scale: scale.map((item) => Math.max(0.001, item)) as [number, number, number],
                },
                { record: false },
              )
            }
          />
        </InspectorBlock>
        {node.type === 'mesh' && (
          <>
            <InspectorBlock
              title={
                isModelGeometry(node.geometry) ? (
                  <>
                    {messages.editorModel} (
                    <span className="block-title-code">{node.geometry.meshKey}</span>)
                  </>
                ) : isSweepGeometry(node.geometry) ? (
                  <>
                    {messages.editorSweep} (<span className="block-title-code">sweep</span>)
                  </>
                ) : isCustomGeometry(node.geometry as unknown) ? (
                  <>
                    {messages.editorCustomGeometry} (
                    <span className="block-title-code">custom</span>)
                  </>
                ) : (
                  <>
                    {messages.editorGeometry} (
                    <span className="block-title-code">{node.geometry.shape}</span>)
                  </>
                )
              }
              action={
                isModelGeometry(node.geometry) ||
                isSweepGeometry(node.geometry) ||
                isCustomGeometry(node.geometry as unknown) ? undefined : (
                  <button
                    type="button"
                    className="icon-button tiny"
                    title={messages.editorRestoreDefaults}
                    aria-label={messages.editorRestoreDefaults}
                    disabled={!isGeometryResettable(node.geometry)}
                    onClick={() => {
                      if (!isModelGeometry(node.geometry)) {
                        setGeometry(node.id, resetGeometryToDefaults(node.geometry))
                      }
                    }}
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                  </button>
                )
              }
            >
              {isCustomGeometry(node.geometry as unknown) ? (
                <CustomGeometryInfo geometry={node.geometry as unknown as CustomGeometry} />
              ) : isModelGeometry(node.geometry) ? (
                <ModelGeometryInfo geometry={node.geometry} />
              ) : isSweepGeometry(node.geometry) ? (
                <SweepGeometryEditor node={node} displayFactor={displayFactor} />
              ) : (
                <>
                  <div className="param-grid">
                    {(() => {
                      const definition = getGeometryDefinition(node.geometry.shape)
                      const params = node.geometry.params as Record<string, number>
                      const fastenerKeys =
                        node.geometry.kind === 'procedural' &&
                        node.geometry.shape === 'threadedFastener'
                          ? visibleFastenerParamKeys(node.geometry.partType, node.geometry.headType)
                          : null

                      const fields = definition
                        ? definition.params
                            .filter(
                              (param) =>
                                !param.hidden && (!fastenerKeys || fastenerKeys.has(param.key)),
                            )
                            .map((param) => ({
                              key: param.key,
                              label: param.label,
                              value:
                                params[param.key] !== undefined
                                  ? params[param.key]!
                                  : fastenerParamFallback(node.geometry, param.key, param.default),
                              step: param.step,
                              min: param.min,
                              max: param.max,
                              integer: param.integer,
                              slider: SLIDER_PARAM_KEYS.has(param.key),
                            }))
                        : Object.entries(params).map(([key, value]) => ({
                            key,
                            label: key,
                            value,
                            step: key.includes('Segments') ? 1 : 0.01,
                            min: key.includes('Segments') ? 1 : 0.001,
                            max: undefined,
                            integer: key.includes('Segments'),
                            slider: false,
                          }))

                      return fields.map((field) => {
                        // 楔形纹理角度作为派生控件单独展示（与高度/顶点角联动）。
                        if (field.key === 'uvRotation') return null
                        const lengthField = DISPLAY_LENGTH_PARAM_KEYS.has(field.key)
                        const factor = lengthField ? displayFactor : 1
                        return (
                          <NumberField
                            key={field.key}
                            label={messages[PARAM_LABEL_KEYS[field.label]] ?? field.label}
                            value={roundLength(field.value * factor)}
                            step={field.step * factor}
                            min={field.min === undefined ? undefined : field.min * factor}
                            max={field.max === undefined ? undefined : field.max * factor}
                            integer={field.integer}
                            slider={field.slider}
                            onChange={(next) => {
                              const stored = lengthField ? roundLength(next / factor) : next
                              const nextParams = { ...params, [field.key]: stored }
                              const fitted =
                                field.key === 'width' ||
                                field.key === 'height' ||
                                field.key === 'leftAngle' ||
                                field.key === 'rightAngle'
                                  ? fitOpeningsAfterResize(
                                      node.geometry as EditableGeometry,
                                      nextParams,
                                    )
                                  : null
                              setGeometry(
                                node.id,
                                fitted ??
                                  ({
                                    ...(node.geometry as EditableGeometry),
                                    params: nextParams,
                                  } as EditableGeometry),
                                { record: false },
                              )
                            }}
                          />
                        )
                      })
                    })()}
                    {wedgeParams && (
                      <NumberField
                        label={messages.editorParamApexAngle}
                        value={Number(
                          (
                            2 *
                            Math.atan(wedgeParams.width / 2 / wedgeParams.height) *
                            (180 / Math.PI)
                          ).toFixed(1),
                        )}
                        step={1}
                        min={5}
                        max={175}
                        onChange={(next) => {
                          const height = wedgeParams.width / 2 / Math.tan((next * Math.PI) / 360)
                          setGeometry(
                            node.id,
                            {
                              ...(node.geometry as EditableGeometry),
                              params: { ...wedgeParams, height },
                            } as EditableGeometry,
                            { record: false },
                          )
                        }}
                      />
                    )}
                    {wedgeParams && (
                      <NumberField
                        label={messages.editorParamTextureAngle}
                        value={wedgeParams.uvRotation ?? 0}
                        step={1}
                        min={-180}
                        max={180}
                        onChange={(next) => {
                          setGeometry(
                            node.id,
                            {
                              ...(node.geometry as EditableGeometry),
                              params: { ...wedgeParams, uvRotation: next },
                            } as EditableGeometry,
                            { record: false },
                          )
                        }}
                      />
                    )}
                    {node.geometry.shape === 'surfaceOfRevolution' && (
                      <label className="field geometry-profile-field">
                        <TruncatedText text={messages.editorParamProfile} />
                        <SelectField
                          value={node.geometry.profile}
                          ariaLabel={messages.editorParamProfile}
                          options={REVOLUTION_PROFILES.map((profile) => ({
                            value: profile,
                            label:
                              messages[PROFILE_LABEL_KEYS[profile]] ?? messages.editorParamProfile,
                          }))}
                          onChange={(value) => {
                            if (
                              isModelGeometry(node.geometry) ||
                              node.geometry.shape !== 'surfaceOfRevolution'
                            ) {
                              return
                            }
                            setGeometry(node.id, {
                              ...node.geometry,
                              profile: value as RevolutionProfile,
                            })
                          }}
                        />
                      </label>
                    )}
                    {node.geometry.shape === 'extrusionProfile' && (
                      <label className="field geometry-profile-field">
                        <TruncatedText text={messages.editorParamSeries} />
                        <SelectField
                          value={node.geometry.series}
                          ariaLabel={messages.editorParamSeries}
                          options={EXTRUSION_SERIES.map((series) => ({
                            value: series,
                            label: series,
                          }))}
                          onChange={(value) => {
                            if (
                              isModelGeometry(node.geometry) ||
                              node.geometry.shape !== 'extrusionProfile'
                            ) {
                              return
                            }
                            setGeometry(node.id, {
                              ...node.geometry,
                              series: value as ExtrusionSeries,
                              params: {
                                ...node.geometry.params,
                                size:
                                  EXTRUSION_SERIES_SPECS[value as ExtrusionSeries].size *
                                  UNIT_TO_METERS[projectType?.displayUnit ?? 'm'],
                              },
                            })
                          }}
                        />
                      </label>
                    )}
                    {node.geometry.kind === 'procedural' &&
                      node.geometry.shape === 'involuteGear' &&
                      node.geometry.params.teeth < 17 && (
                        <p className="muted small">{messages.editorGearUndercutHint}</p>
                      )}
                    {node.geometry.shape === 'threadedFastener' && (
                      <>
                        <label className="field geometry-profile-field">
                          <TruncatedText text={messages.editorParamPartType} />
                          <SelectField
                            value={node.geometry.partType}
                            ariaLabel={messages.editorParamPartType}
                            options={FASTENER_PART_TYPES.map((partType) => ({
                              value: partType,
                              label:
                                messages[PART_TYPE_LABEL_KEYS[partType]] ??
                                messages.editorParamPartType,
                            }))}
                            onChange={(value) => {
                              if (
                                isModelGeometry(node.geometry) ||
                                node.geometry.shape !== 'threadedFastener'
                              ) {
                                return
                              }
                              setGeometry(node.id, {
                                ...node.geometry,
                                partType: value as FastenerPartType,
                                headType:
                                  value === 'setScrew'
                                    ? 'set'
                                    : node.geometry.partType === 'setScrew' &&
                                        node.geometry.headType === 'set'
                                      ? 'hex'
                                      : node.geometry.headType,
                              })
                            }}
                          />
                        </label>
                        {(node.geometry.partType === 'bolt' ||
                          node.geometry.partType === 'screw') && (
                          <label className="field geometry-profile-field">
                            <TruncatedText text={messages.editorParamHeadType} />
                            <SelectField
                              value={node.geometry.headType}
                              ariaLabel={messages.editorParamHeadType}
                              options={FASTENER_HEAD_TYPES.map((headType) => ({
                                value: headType,
                                label:
                                  messages[HEAD_TYPE_LABEL_KEYS[headType]] ??
                                  messages.editorParamHeadType,
                              }))}
                              onChange={(value) => {
                                if (
                                  isModelGeometry(node.geometry) ||
                                  node.geometry.shape !== 'threadedFastener'
                                ) {
                                  return
                                }
                                setGeometry(node.id, {
                                  ...node.geometry,
                                  headType: value as FastenerHeadType,
                                })
                              }}
                            />
                          </label>
                        )}
                        {node.geometry.partType !== 'nut' &&
                          node.geometry.partType !== 'washer' && (
                            <label className="field geometry-profile-field">
                              <TruncatedText text={messages.editorParamThreadGrade} />
                              <SelectField
                                value={node.geometry.threadGrade}
                                ariaLabel={messages.editorParamThreadGrade}
                                options={FASTENER_THREAD_GRADES.map((grade) => ({
                                  value: grade,
                                  label:
                                    messages[THREAD_GRADE_LABEL_KEYS[grade]] ??
                                    messages.editorParamThreadGrade,
                                }))}
                                onChange={(value) => {
                                  if (
                                    isModelGeometry(node.geometry) ||
                                    node.geometry.shape !== 'threadedFastener'
                                  ) {
                                    return
                                  }
                                  setGeometry(node.id, {
                                    ...node.geometry,
                                    threadGrade: value as FastenerThreadGrade,
                                  })
                                }}
                              />
                            </label>
                          )}
                      </>
                    )}
                  </div>
                  {hasWallOpenings(node.geometry) && (
                    <WallOpeningsEditor
                      geometry={node.geometry}
                      displayFactor={displayFactor}
                      onChange={(next, options) => setGeometry(node.id, next, options)}
                    />
                  )}
                </>
              )}
            </InspectorBlock>

            <RadialArrayForm node={node} />

            <MeshEditPanel
              node={node as unknown as MeshSceneNodeV3}
              scene={scene}
              displayFactor={displayFactor}
              materialOptions={singleMaterialOptions}
            />

            <ModifierPanel
              node={node as unknown as MeshSceneNodeV3}
              scene={scene}
              displayFactor={displayFactor}
              displayUnit={displayUnitOf(projectType)}
            />

            <MaterialSlotsPanel
              node={node as unknown as MeshSceneNodeV3}
              materialOptions={singleMaterialOptions}
              defaultMaterialId={defaultMaterialId}
            />

            <InspectorBlock title={messages.editorMaterial}>
              <MaterialFieldRow
                label={messages.editorMaterialCurrent}
                action={
                  currentMaterial ? (
                    <button
                      type="button"
                      className="icon-button tiny danger"
                      title={messages.editorMaterialDelete}
                      aria-label={messages.editorMaterialDelete}
                      onClick={() => setPendingMaterialDelete(materialId ?? '')}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                    </button>
                  ) : undefined
                }
              >
                <SelectField
                  ariaLabel={messages.editorMaterialCurrent}
                  value={node.materialId ?? ''}
                  onChange={(next) => setMaterialRef(node.id, next || defaultMaterialId || null)}
                  options={singleMaterialOptions}
                />
              </MaterialFieldRow>

              {currentMaterial && (
                <>
                  <MaterialCreatePicker
                    templates={materials}
                    onDuplicate={duplicateMaterial}
                    onCreate={createMaterialFromTemplate}
                  />
                  <MaterialFields
                    materials={[currentMaterial]}
                    textureOptions={textureOptions}
                    onUpload={uploadTexture}
                    onPatch={(patch, record) =>
                      patchNodeMaterial(
                        node.id,
                        patch(currentMaterial),
                        record === undefined ? undefined : { record },
                      )
                    }
                  />
                </>
              )}
              <div className="inspector-row is-flags">
                <TriStateCheck
                  label={messages.editorCastShadow}
                  checked={node.castShadow}
                  onChange={(next) => patchNode(node.id, { castShadow: next })}
                />
                <TriStateCheck
                  label={messages.editorReceiveShadow}
                  checked={node.receiveShadow}
                  onChange={(next) => patchNode(node.id, { receiveShadow: next })}
                />
                {currentMaterial && (
                  <FlatShadingField
                    materials={[currentMaterial]}
                    onPatch={(patch, record) =>
                      patchNodeMaterial(
                        node.id,
                        patch(currentMaterial),
                        record === undefined ? undefined : { record },
                      )
                    }
                  />
                )}
              </div>
              {currentMaterial && (
                <MaterialSideField
                  materials={[currentMaterial]}
                  envIntensity={
                    <NumberField
                      label={messages.editorMaterialEnvIntensity}
                      value={materialEnvMapIntensity[materialId!] ?? 1}
                      step={0.05}
                      min={0}
                      max={2}
                      onChange={(value) => setMaterialEnvMapIntensity(materialId!, value)}
                    />
                  }
                  onPatch={(patch, record) =>
                    patchNodeMaterial(
                      node.id,
                      patch(currentMaterial),
                      record === undefined ? undefined : { record },
                    )
                  }
                />
              )}
            </InspectorBlock>
          </>
        )}

        {(node.type === 'group' || node.type === 'mesh') && (
          <InspectorBlock
            title={messages.editorAutoDoor}
            action={
              <button
                type="button"
                role="switch"
                aria-checked={autoDoor !== null}
                aria-label={messages.editorAutoDoorEnable}
                title={messages.editorAutoDoorEnable}
                className="snap-switch"
                onClick={() =>
                  patchNode(node.id, {
                    autoDoor: autoDoor ? undefined : { ...DEFAULT_AUTO_DOOR },
                  })
                }
              >
                <span className="snap-switch-knob" aria-hidden="true" />
              </button>
            }
          >
            {autoDoor && (
              <>
                <div className="param-grid">
                  <label className="field">
                    <TruncatedText text={messages.editorAutoDoorHinge} />
                    <SelectField
                      ariaLabel={messages.editorAutoDoorHinge}
                      value={autoDoor.hinge}
                      onChange={(next) =>
                        patchNode(
                          node.id,
                          { autoDoor: { ...autoDoor, hinge: next === 'max' ? 'max' : 'min' } },
                          { record: false },
                        )
                      }
                      options={[
                        { value: 'min', label: messages.editorAutoDoorHingeMin },
                        { value: 'max', label: messages.editorAutoDoorHingeMax },
                      ]}
                    />
                  </label>
                  <NumberField
                    label={messages.editorAutoDoorAngle}
                    value={autoDoor.openAngleDeg}
                    step={5}
                    min={30}
                    max={150}
                    onChange={(value) =>
                      patchNode(
                        node.id,
                        { autoDoor: { ...autoDoor, openAngleDeg: value } },
                        {
                          record: false,
                        },
                      )
                    }
                  />
                </div>
                <div className="param-grid">
                  <NumberField
                    label={`${messages.editorAutoDoorOpenDistance} (${displayUnitOf(projectType)})`}
                    value={roundLength(autoDoor.openDistance * displayFactor)}
                    step={0.1 * displayFactor}
                    min={0.5 * displayFactor}
                    max={10 * displayFactor}
                    onChange={(value) => {
                      const openDistance = roundLength(value / displayFactor)
                      patchNode(
                        node.id,
                        {
                          autoDoor: {
                            ...autoDoor,
                            openDistance,
                            // 关闭必须晚于触发，避免门在阈值附近抖动。
                            closeDistance: Math.max(
                              autoDoor.closeDistance,
                              roundLength(openDistance + 0.2),
                            ),
                          },
                        },
                        { record: false },
                      )
                    }}
                  />
                  <NumberField
                    label={`${messages.editorAutoDoorCloseDistance} (${displayUnitOf(projectType)})`}
                    value={roundLength(autoDoor.closeDistance * displayFactor)}
                    step={0.1 * displayFactor}
                    min={0.8 * displayFactor}
                    max={20 * displayFactor}
                    onChange={(value) =>
                      patchNode(
                        node.id,
                        {
                          autoDoor: {
                            ...autoDoor,
                            closeDistance: Math.max(
                              roundLength(value / displayFactor),
                              roundLength(autoDoor.openDistance + 0.2),
                            ),
                          },
                        },
                        { record: false },
                      )
                    }
                  />
                </div>
                <TriStateCheck
                  label={messages.editorAutoDoorAutoClose}
                  checked={autoDoor.autoClose}
                  onChange={(next) =>
                    patchNode(
                      node.id,
                      { autoDoor: { ...autoDoor, autoClose: next } },
                      { record: false },
                    )
                  }
                />
                <small className="field-hint">{messages.editorAutoDoorHint}</small>
              </>
            )}
          </InspectorBlock>
        )}

        {(node.type === 'group' || node.type === 'mesh') && (
          <InspectorBlock
            title={messages.editorMotion}
            action={
              <button
                type="button"
                role="switch"
                aria-checked={motion !== null}
                aria-label={messages.editorMotionEnable}
                title={messages.editorMotionEnable}
                className="snap-switch"
                onClick={() =>
                  patchNode(node.id, {
                    motion: motion ? undefined : createDefaultMotion('spin'),
                  })
                }
              >
                <span className="snap-switch-knob" aria-hidden="true" />
              </button>
            }
          >
            {motion && (
              <>
                <div className="param-grid">
                  <label className="field">
                    <TruncatedText text={messages.editorMotionType} />
                    <SelectField
                      ariaLabel={messages.editorMotionType}
                      value={motion.type}
                      onChange={(next) =>
                        patchNode(node.id, {
                          motion: changeMotionType(motion, next as MotionType),
                        })
                      }
                      options={[
                        { value: 'spin', label: messages.editorMotionSpin },
                        { value: 'oscillate', label: messages.editorMotionOscillate },
                        { value: 'float', label: messages.editorMotionFloat },
                        { value: 'pulse', label: messages.editorMotionPulse },
                        { value: 'path', label: messages.editorMotionPath },
                      ]}
                    />
                  </label>
                  {'axis' in motion && (
                    <label className="field">
                      <TruncatedText text={messages.editorMotionAxis} />
                      <SelectField
                        ariaLabel={messages.editorMotionAxis}
                        value={motion.axis}
                        onChange={(next) =>
                          patchNode(
                            node.id,
                            {
                              motion: {
                                ...motion,
                                axis: next === 'x' || next === 'z' ? next : 'y',
                              } as MotionConfig,
                            },
                            { record: false },
                          )
                        }
                        options={[
                          { value: 'x', label: 'X' },
                          { value: 'y', label: 'Y' },
                          { value: 'z', label: 'Z' },
                        ]}
                      />
                    </label>
                  )}
                </div>

                {motion.type === 'path' && (
                  <div className="param-grid">
                    <label className="field">
                      <TruncatedText text={messages.editorMotionPathPlane} />
                      <SelectField
                        ariaLabel={messages.editorMotionPathPlane}
                        value={motion.plane}
                        onChange={(next) =>
                          patchNode(
                            node.id,
                            { motion: { ...motion, plane: next === 'xz' ? 'xz' : 'xy' } },
                            { record: false },
                          )
                        }
                        options={[
                          { value: 'xy', label: 'XY' },
                          { value: 'xz', label: 'XZ' },
                        ]}
                      />
                    </label>
                    <label className="field">
                      <TruncatedText text={messages.editorMotionPathMode} />
                      <SelectField
                        ariaLabel={messages.editorMotionPathMode}
                        value={motion.mode}
                        onChange={(next) =>
                          patchNode(
                            node.id,
                            { motion: { ...motion, mode: next === 'open' ? 'open' : 'closed' } },
                            { record: false },
                          )
                        }
                        options={[
                          { value: 'closed', label: messages.editorMotionPathClosed },
                          { value: 'open', label: messages.editorMotionPathOpen },
                        ]}
                      />
                    </label>
                  </div>
                )}

                <div className="param-grid">
                  {motion.type === 'path' && (
                    <NumberField
                      label={`${messages.editorMotionPathSpeed} (m/s)`}
                      value={motion.speed}
                      step={0.01}
                      min={-5}
                      max={5}
                      onChange={(value) =>
                        patchNode(
                          node.id,
                          { motion: { ...motion, speed: value } },
                          { record: false },
                        )
                      }
                    />
                  )}
                  {motion.type === 'spin' && (
                    <NumberField
                      label={messages.editorMotionRpm}
                      value={motion.rpm}
                      step={5}
                      min={-600}
                      max={600}
                      onChange={(value) =>
                        patchNode(node.id, { motion: { ...motion, rpm: value } }, { record: false })
                      }
                    />
                  )}
                  {motion.type === 'oscillate' && (
                    <NumberField
                      label={`${messages.editorMotionAmplitude} (${displayUnitOf(projectType)})`}
                      value={roundLength(motion.amplitude * displayFactor)}
                      step={0.01 * displayFactor}
                      min={0}
                      max={10 * displayFactor}
                      onChange={(value) =>
                        patchNode(
                          node.id,
                          {
                            motion: {
                              ...motion,
                              amplitude: roundLength(value / displayFactor),
                            },
                          },
                          { record: false },
                        )
                      }
                    />
                  )}
                  {motion.type === 'float' && (
                    <NumberField
                      label={`${messages.editorMotionAmplitude} (${displayUnitOf(projectType)})`}
                      value={roundLength(motion.amplitude * displayFactor)}
                      step={0.01 * displayFactor}
                      min={0}
                      max={10 * displayFactor}
                      onChange={(value) =>
                        patchNode(
                          node.id,
                          {
                            motion: {
                              ...motion,
                              amplitude: roundLength(value / displayFactor),
                            },
                          },
                          { record: false },
                        )
                      }
                    />
                  )}
                  {motion.type === 'pulse' && (
                    <NumberField
                      label={`${messages.editorMotionAmplitude} (%)`}
                      value={roundLength(motion.amplitude * 100)}
                      step={1}
                      min={0}
                      max={100}
                      onChange={(value) =>
                        patchNode(
                          node.id,
                          {
                            motion: {
                              ...motion,
                              amplitude: Math.min(1, Math.max(0, value / 100)),
                            },
                          },
                          { record: false },
                        )
                      }
                    />
                  )}
                  {motion.type !== 'spin' && motion.type !== 'path' && (
                    <NumberField
                      label={`${messages.editorMotionFrequency} (Hz)`}
                      value={motion.frequency}
                      step={0.1}
                      min={0.01}
                      max={20}
                      onChange={(value) =>
                        patchNode(
                          node.id,
                          { motion: { ...motion, frequency: value } },
                          { record: false },
                        )
                      }
                    />
                  )}
                  <NumberField
                    label={`${messages.editorMotionPhase} (°)`}
                    value={motion.phaseDeg}
                    step={15}
                    min={-360}
                    max={360}
                    onChange={(value) =>
                      patchNode(
                        node.id,
                        { motion: { ...motion, phaseDeg: value } },
                        { record: false },
                      )
                    }
                  />
                </div>

                {motion.type === 'spin' && (
                  <div className="param-grid">
                    <label className="field">
                      <TruncatedText text={messages.editorMotionPivot} />
                      <SelectField
                        ariaLabel={messages.editorMotionPivot}
                        value={motion.pivot}
                        onChange={(next) =>
                          patchNode(
                            node.id,
                            {
                              motion: { ...motion, pivot: next === 'center' ? 'center' : 'origin' },
                            },
                            { record: false },
                          )
                        }
                        options={[
                          { value: 'origin', label: messages.editorMotionPivotOrigin },
                          { value: 'center', label: messages.editorMotionPivotCenter },
                        ]}
                      />
                    </label>
                  </div>
                )}

                {motion.type === 'path' && (
                  <>
                    <div className="param-grid">
                      <label className="field">
                        <TruncatedText text={messages.editorMotionPathOrientation} />
                        <SelectField
                          ariaLabel={messages.editorMotionPathOrientation}
                          value={motion.orientation}
                          onChange={(next) =>
                            patchNode(
                              node.id,
                              {
                                motion: {
                                  ...motion,
                                  orientation: next === 'fixed' ? 'fixed' : 'tangent',
                                },
                              },
                              { record: false },
                            )
                          }
                          options={[
                            { value: 'tangent', label: messages.editorMotionPathTangent },
                            { value: 'fixed', label: messages.editorMotionPathFixed },
                          ]}
                        />
                      </label>
                      <label className="field">
                        <TruncatedText text={messages.editorMotionPathOffset} />
                        <SelectField
                          ariaLabel={messages.editorMotionPathOffset}
                          value={motion.offsetMode}
                          onChange={(next) =>
                            patchNode(
                              node.id,
                              {
                                motion: {
                                  ...motion,
                                  offsetMode: next === 'even' ? 'even' : 'fromPosition',
                                },
                              },
                              { record: false },
                            )
                          }
                          options={[
                            {
                              value: 'fromPosition',
                              label: messages.editorMotionPathOffsetFromPosition,
                            },
                            { value: 'even', label: messages.editorMotionPathOffsetEven },
                          ]}
                        />
                      </label>
                    </div>

                    {motion.mode === 'open' && (
                      <div className="param-grid">
                        <label className="field">
                          <TruncatedText text={messages.editorMotionPathLoop} />
                          <SelectField
                            ariaLabel={messages.editorMotionPathLoop}
                            value={motion.loop}
                            onChange={(next) =>
                              patchNode(
                                node.id,
                                {
                                  motion: {
                                    ...motion,
                                    loop: next === 'clamp' ? 'clamp' : 'pingpong',
                                  },
                                },
                                { record: false },
                              )
                            }
                            options={[
                              { value: 'pingpong', label: messages.editorMotionPathPingpong },
                              { value: 'clamp', label: messages.editorMotionPathClamp },
                            ]}
                          />
                        </label>
                      </div>
                    )}

                    <div className="param-grid">
                      <button
                        type="button"
                        className="button button-ghost button-sm path-fit-button"
                        disabled={pathFitCandidates.length < 2}
                        onClick={fitPathFromChildren}
                      >
                        {messages.editorMotionPathFit}
                      </button>
                    </div>
                    <small className="field-hint">
                      {messages.editorMotionPathPoints}: {motion.points.length}
                      {' · '}
                      {pathFitCandidates.length < 2
                        ? messages.editorMotionPathFitEmpty
                        : messages.editorMotionPathFitHint}
                    </small>
                    <small className="field-hint">{messages.editorMotionPathHint}</small>
                  </>
                )}

                <TriStateCheck
                  label={messages.editorMotionPreview}
                  checked={motionPreview}
                  onChange={setMotionPreview}
                />
                <small className="field-hint">{messages.editorMotionHint}</small>
              </>
            )}
            {motionNodeCount > 64 && (
              <small className="field-hint">
                {messages.editorMotionLimitHint} ({motionNodeCount})
              </small>
            )}
          </InspectorBlock>
        )}

        {(node.type === 'group' || node.type === 'mesh') && (
          <InspectorBlock
            title={messages.editorExplode}
            action={
              <button
                type="button"
                role="switch"
                aria-checked={explode !== null}
                aria-label={messages.editorExplodeEnable}
                title={messages.editorExplodeEnable}
                className="snap-switch"
                disabled={!explodeReady && explode === null}
                onClick={() => {
                  if (explode) {
                    patchNode(node.id, { explode: undefined })
                    setExplodeProgress(0)
                  } else if (explodeReady) {
                    patchNode(node.id, { explode: createDefaultExplodeConfig() })
                    setExplodeProgress(0)
                  }
                }}
              >
                <span className="snap-switch-knob" aria-hidden="true" />
              </button>
            }
          >
            {explode ? (
              <>
                <div className="param-grid">
                  <label className="field">
                    <TruncatedText text={messages.editorExplodeMode} />
                    <SelectField
                      ariaLabel={messages.editorExplodeMode}
                      value={explode.mode}
                      onChange={(next) =>
                        patchNode(node.id, {
                          explode: { ...explode, mode: next === 'axis' ? 'axis' : 'radial' },
                        })
                      }
                      options={[
                        { value: 'radial', label: messages.editorExplodeRadial },
                        { value: 'axis', label: messages.editorExplodeAxial },
                      ]}
                    />
                  </label>
                  {explode.mode === 'axis' && (
                    <label className="field">
                      <TruncatedText text={messages.editorExplodeAxis} />
                      <SelectField
                        ariaLabel={messages.editorExplodeAxis}
                        value={explode.axis}
                        onChange={(next) =>
                          patchNode(
                            node.id,
                            {
                              explode: {
                                ...explode,
                                axis: next === 'x' || next === 'z' ? next : 'y',
                              },
                            },
                            { record: false },
                          )
                        }
                        options={[
                          { value: 'x', label: 'X' },
                          { value: 'y', label: 'Y' },
                          { value: 'z', label: 'Z' },
                        ]}
                      />
                    </label>
                  )}
                </div>

                <div className="param-grid">
                  <NumberField
                    label={`${messages.editorExplodeDistance} (%)`}
                    value={Number((explode.spread * 100).toFixed(2))}
                    step={5}
                    min={0}
                    max={200}
                    onChange={(value) =>
                      patchNode(
                        node.id,
                        {
                          explode: {
                            ...explode,
                            spread: Math.min(2, Math.max(0, value / 100)),
                          },
                        },
                        { record: false },
                      )
                    }
                  />
                </div>

                <div className="param-grid">
                  <NumberField
                    label={`${messages.editorExplodeStagger} (%)`}
                    value={Math.round(explode.stagger * 100)}
                    step={5}
                    min={0}
                    max={100}
                    onChange={(value) =>
                      patchNode(
                        node.id,
                        {
                          explode: {
                            ...explode,
                            stagger: Math.min(1, Math.max(0, value / 100)),
                          },
                        },
                        { record: false },
                      )
                    }
                  />
                  <NumberField
                    label={`${messages.editorExplodeDuration} (s)`}
                    value={Number(explode.duration.toFixed(2))}
                    step={0.1}
                    min={0.2}
                    max={10}
                    onChange={(value) =>
                      patchNode(
                        node.id,
                        {
                          explode: {
                            ...explode,
                            duration: Math.min(10, Math.max(0.2, value)),
                          },
                        },
                        { record: false },
                      )
                    }
                  />
                </div>

                <div className="param-grid">
                  <label className="field">
                    <TruncatedText text={messages.editorExplodePlayback} />
                    <SelectField
                      ariaLabel={messages.editorExplodePlayback}
                      value={explode.playback}
                      onChange={(next) =>
                        patchNode(node.id, {
                          explode: {
                            ...explode,
                            playback: next === 'loop' || next === 'pingpong' ? next : 'once',
                          },
                        })
                      }
                      options={[
                        { value: 'once', label: messages.editorExplodeOnce },
                        { value: 'loop', label: messages.editorExplodeLoop },
                        { value: 'pingpong', label: messages.editorExplodePingpong },
                      ]}
                    />
                  </label>
                  <TriStateCheck
                    label={messages.editorExplodeAutoPlay}
                    checked={explode.autoPlay}
                    onChange={(checked) =>
                      patchNode(node.id, { explode: { ...explode, autoPlay: checked } })
                    }
                  />
                </div>

                <div className="param-grid">
                  <NumberField
                    label={`${messages.editorExplodeProgress} (%)`}
                    value={Math.round(explodeProgress * 100)}
                    step={1}
                    min={0}
                    max={100}
                    slider
                    onChange={(value) => setExplodeProgress(Math.min(1, Math.max(0, value / 100)))}
                  />
                </div>

                {explodeChildren.length > 100 && (
                  <small className="field-hint">
                    {messages.editorExplodeLargeHint} ({explodeChildren.length})
                  </small>
                )}
                {explodeKeyframeConflict && (
                  <small className="field-hint">{messages.editorExplodeKeyframeConflict}</small>
                )}
                <small className="field-hint">{messages.editorExplodeHint}</small>
              </>
            ) : (
              !explodeReady && (
                <small className="field-hint">{messages.editorExplodeNeedsChildren}</small>
              )
            )}
          </InspectorBlock>
        )}

        <SnapSettings />

        {node.type === 'light' && (
          <InspectorBlock
            title={
              <>
                {messages.editorLight} (<span className="block-title-code">{node.light.kind}</span>)
              </>
            }
          >
            <div className="param-grid equal-3">
              <label className="field">
                <TruncatedText text={messages.editorLightColor} />
                <input
                  type="color"
                  value={node.light.color}
                  onChange={(event) =>
                    setLight(node.id, { color: event.target.value }, { record: true })
                  }
                />
              </label>
              <NumberField
                label={messages.editorLightIntensity}
                value={node.light.intensity}
                step={0.1}
                min={0}
                max={50}
                onChange={(value) => setLight(node.id, { intensity: value }, { record: false })}
              />
            </div>
            {(node.light.kind === 'point' || node.light.kind === 'spot') && (
              <div className="param-grid equal-3">
                <NumberField
                  label={messages.editorLightDistance}
                  value={node.light.distance ?? 0}
                  step={1}
                  min={0}
                  max={200}
                  onChange={(value) => setLight(node.id, { distance: value }, { record: false })}
                />
                {node.light.kind === 'spot' && (
                  <>
                    <NumberField
                      label={messages.editorLightAngle}
                      value={Number(((node.light.angle ?? Math.PI / 6) * 180) / Math.PI)}
                      step={1}
                      min={1}
                      max={179}
                      onChange={(value) =>
                        setLight(
                          node.id,
                          { angle: (Math.min(179, Math.max(1, value)) * Math.PI) / 180 },
                          { record: false },
                        )
                      }
                    />
                    <NumberField
                      label={messages.editorLightPenumbra}
                      value={node.light.penumbra ?? 0.3}
                      step={0.05}
                      min={0}
                      max={1}
                      onChange={(value) =>
                        setLight(node.id, { penumbra: value }, { record: false })
                      }
                    />
                  </>
                )}
              </div>
            )}
            {node.light.kind === 'hemisphere' && (
              <div className="param-grid equal-3">
                <label className="field">
                  <TruncatedText text={messages.editorLightGroundColor} />
                  <input
                    type="color"
                    value={hemisphereGroundColors[node.id] ?? '#444444'}
                    onChange={(event) => setHemisphereGroundColor(node.id, event.target.value)}
                  />
                </label>
              </div>
            )}
            <VectorField
              layout="rows"
              label={messages.editorLightTarget}
              value={node.light.target}
              onChange={(target) => setLight(node.id, { target }, { record: false })}
            />
            <TriStateCheck
              label={messages.editorCastShadow}
              checked={node.light.castShadow}
              onChange={(next) => setLight(node.id, { castShadow: next }, { record: true })}
            />

            {/* M4-2：进阶灯光（面光/色温/IES 预设/灯光链接）。 */}
            <div className="param-grid equal-3">
              <label className="field">
                <TruncatedText text={messages.editorLightKind} />
                <SelectField
                  ariaLabel={messages.editorLightKind}
                  value={node.light.kind}
                  options={LIGHT_KIND_OPTIONS.map((option) => ({
                    value: option,
                    label: option === 'rectArea' ? messages.editorLightRectArea : option,
                  }))}
                  onChange={(value) =>
                    setLight(
                      node.id,
                      {
                        kind: value as typeof node.light.kind,
                        ...(value === 'rectArea'
                          ? {
                              width: node.light.width ?? 1,
                              height: node.light.height ?? 1,
                              castShadow: false,
                            }
                          : {}),
                      },
                      { record: true },
                    )
                  }
                />
              </label>
              <NumberField
                label={messages.editorLightTemperature}
                value={node.light.colorTemperature ?? 0}
                step={100}
                min={0}
                max={20000}
                onChange={(value) =>
                  setLight(
                    node.id,
                    value >= 1000
                      ? { colorTemperature: Math.round(value) }
                      : { colorTemperature: undefined },
                    { record: false },
                  )
                }
              />
              <label className="field">
                <TruncatedText text={messages.editorLightIes} />
                <SelectField
                  ariaLabel={messages.editorLightIes}
                  value={node.light.ies ?? 'off'}
                  options={(['off', 'downlight', 'wallwash', 'spot'] as const).map((value) => ({
                    value,
                    label:
                      value === 'off'
                        ? messages.editorLightIesOff
                        : value === 'downlight'
                          ? messages.editorLightIesDownlight
                          : value === 'wallwash'
                            ? messages.editorLightIesWallwash
                            : messages.editorLightIesSpot,
                  }))}
                  onChange={(value) =>
                    setLight(
                      node.id,
                      { ies: value as 'off' | 'downlight' | 'wallwash' | 'spot' },
                      { record: true },
                    )
                  }
                />
              </label>
            </div>
            {node.light.kind === 'rectArea' && (
              <div className="param-grid equal-3">
                <NumberField
                  label={messages.editorLightRectAreaWidth}
                  value={node.light.width ?? 1}
                  step={0.1}
                  min={0.05}
                  max={20}
                  onChange={(value) => setLight(node.id, { width: value }, { record: false })}
                />
                <NumberField
                  label={messages.editorLightRectAreaHeight}
                  value={node.light.height ?? 1}
                  step={0.1}
                  min={0.05}
                  max={20}
                  onChange={(value) => setLight(node.id, { height: value }, { record: false })}
                />
              </div>
            )}
            <small className="field-hint">
              {node.light.kind === 'rectArea'
                ? messages.editorLightRectAreaNoShadow
                : messages.editorLightTemperatureHint}
            </small>
            <div className="material-subhead">{messages.editorLightLink}</div>
            {(scene.collections ?? []).length === 0 ? (
              <small className="field-hint">{messages.editorLightLinkHint}</small>
            ) : (
              <div className="editor-light-links">
                {(scene.collections ?? []).map((collection) => {
                  const linked = node.light.linkCollectionIds ?? []
                  return (
                    <label key={collection.id} className="editor-view-row">
                      <input
                        type="checkbox"
                        checked={linked.includes(collection.id)}
                        onChange={(event) =>
                          setLight(
                            node.id,
                            {
                              linkCollectionIds: event.target.checked
                                ? [...linked, collection.id]
                                : linked.filter((id) => id !== collection.id),
                            },
                            { record: true },
                          )
                        }
                      />
                      <TruncatedText text={collection.name} />
                    </label>
                  )
                })}
              </div>
            )}
          </InspectorBlock>
        )}

        {node.type === 'camera' && (
          <InspectorBlock
            title={
              <>
                {messages.editorCamera} (
                <span className="block-title-code">{node.camera.kind}</span>)
              </>
            }
          >
            <div className="param-grid equal-3">
              <div className="field">
                <TruncatedText text={messages.editorCameraKind} />
                <SelectField
                  ariaLabel={messages.editorCameraKind}
                  value={node.camera.kind}
                  options={[
                    { value: 'perspective', label: messages.editorCameraPerspective },
                    { value: 'orthographic', label: messages.editorCameraOrthographic },
                  ]}
                  onChange={(value) =>
                    setCamera(node.id, {
                      kind: value as 'perspective' | 'orthographic',
                      ...(value === 'orthographic' ? { zoom: node.camera.zoom ?? 1 } : {}),
                    })
                  }
                />
              </div>
              {node.camera.kind === 'perspective' ? (
                <NumberField
                  label={messages.editorCameraFov}
                  value={node.camera.fov}
                  step={1}
                  min={10}
                  max={120}
                  onChange={(value) => setCamera(node.id, { fov: value })}
                />
              ) : (
                <NumberField
                  label={messages.editorCameraZoom}
                  value={node.camera.zoom ?? 1}
                  step={0.1}
                  min={0.01}
                  max={100}
                  onChange={(value) => setCamera(node.id, { zoom: value })}
                />
              )}
              <NumberField
                label={messages.editorCameraNear}
                value={node.camera.near}
                step={0.01}
                min={0.001}
                onChange={(value) => setCamera(node.id, { near: value })}
              />
              <NumberField
                label={messages.editorCameraFar}
                value={node.camera.far}
                step={1}
                min={0.1}
                onChange={(value) => setCamera(node.id, { far: value })}
              />
            </div>
            <VectorField
              layout="rows"
              label={messages.editorCameraTarget}
              value={node.camera.target}
              onChange={(target) => setCamera(node.id, { target })}
            />
            <div className="inspector-camera-actions">
              <button
                type="button"
                className={
                  lookThroughId === node.id
                    ? 'button button-ghost button-sm is-active'
                    : 'button button-ghost button-sm'
                }
                onClick={() => setLookThrough(lookThroughId === node.id ? null : node.id)}
              >
                {lookThroughId === node.id
                  ? messages.editorCameraExitLookThrough
                  : messages.editorCameraLookThrough}
              </button>
              <button
                type="button"
                className="button button-ghost button-sm"
                onClick={() =>
                  setCamera(node.id, {
                    fov: 35,
                    near: 0.1,
                    far: 200,
                    zoom: 1,
                    target: [0, 0.9, 0],
                  })
                }
              >
                {messages.editorCameraReset}
              </button>
              <button
                type="button"
                className="button button-ghost button-sm"
                disabled={scene.editor.activeCameraId === node.id}
                onClick={() => setActiveCamera(node.id)}
              >
                {messages.editorCameraSetActive}
              </button>
            </div>
          </InspectorBlock>
        )}
      </div>

      <ConfirmDialog
        open={pendingMaterialDelete !== ''}
        title={messages.editorMaterialDelete}
        message={messages.editorMaterialDeleteConfirm}
        confirmLabel={messages.editorMaterialDelete}
        cancelLabel={messages.cancel}
        tone="danger"
        onConfirm={() => {
          removeMaterial(pendingMaterialDelete)
          setPendingMaterialDelete('')
        }}
        onClose={() => setPendingMaterialDelete('')}
      />

      <ConfirmDialog
        open={pendingDeleteId !== ''}
        title={messages.editorDeleteNode}
        message={messages.editorDeleteConfirm}
        confirmLabel={messages.editorDeleteNode}
        cancelLabel={messages.cancel}
        tone="danger"
        onConfirm={() => {
          removeNode(pendingDeleteId)
          setPendingDeleteId('')
        }}
        onClose={() => setPendingDeleteId('')}
      />
    </section>
  )
}
