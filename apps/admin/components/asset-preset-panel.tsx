'use client'

import type {
  AdminMessageKey,
  AssetPresetView,
  CreateAssetPresetBody,
  ExtrusionSeries,
  FastenerHeadType,
  FastenerPartType,
  FastenerThreadGrade,
  MaterialView,
  PaginatedData,
  PrimitiveShape,
  ProceduralShape,
  ProjectTypeView,
  RevolutionProfile,
  UpdateAssetPresetBody,
} from '@snap3d/shared'
import {
  ADMIN_PERMISSIONS,
  DEFAULT_PAGE_LIMIT,
  DEFAULT_FASTENER_HEAD_TYPE,
  DEFAULT_FASTENER_PART_TYPE,
  DEFAULT_FASTENER_THREAD_GRADE,
  DEFAULT_PRIMITIVE_PARAMS,
  DEFAULT_PROCEDURAL_PARAMS,
  DEFAULT_REVOLUTION_PROFILE,
  EXTRUSION_SERIES,
  EXTRUSION_SERIES_SPECS,
  FASTENER_HEAD_TYPES,
  FASTENER_PART_TYPES,
  FASTENER_THREAD_GRADES,
  PRIMITIVE_SHAPES,
  PROCEDURAL_SHAPES,
  REVOLUTION_PROFILES,
  assetGeometrySchema,
  collectAssetCategoryOptions,
  getGeometryDefinition,
  hasPermission,
  scaleGeometryParams,
  visibleFastenerParamKeys,
} from '@snap3d/shared'
import {
  App,
  AutoComplete,
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Switch,
  Tabs,
  Tag,
  Typography,
} from 'antd'
import dynamic from 'next/dynamic'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { useAdminProfile } from '@/components/admin-profile'
import { AdminTable } from '@/components/admin-table'
import { AssetImportModal } from '@/components/asset-import-modal'
import { applyFieldErrors, parseJsonText } from '@/components/content-form-utils'
import { TranslationMatrixEditor } from '@/components/content-translation-drawer'
import { useAdminPreferences } from '@/components/preferences-provider'
import { FIXED_ACTIONS_COLUMN } from '@/components/table-actions'
import { useTabAction, type TabActionRegister } from '@/components/tab-action'
import { ThumbnailCell } from '@/components/thumbnail-cell'
import { ThumbnailUpload } from '@/components/thumbnail-upload'
import { ApiError, apiFetch } from '@/lib/api'

// three + @snap3d/scene 体积较大，且只读预览无需 SSR；打开弹层时才加载。
const AssetPreviewModal = dynamic(
  () => import('@/components/asset-preview').then((module) => module.AssetPreviewModal),
  { ssr: false, loading: () => null },
)

/** 墙体依赖场景级 openings，素材台账只存几何参数，2A 不开放为素材。 */
const ASSET_PROCEDURAL_SHAPES = PROCEDURAL_SHAPES.filter((shape) => shape !== 'wall')

const PARAM_LABEL_KEYS: Record<string, AdminMessageKey> = {
  width: 'paramWidth',
  height: 'paramHeight',
  depth: 'paramDepth',
  radius: 'paramRadius',
  topRadius: 'paramTopRadius',
  arcAngle: 'paramArcAngle',
  tube: 'paramTube',
  radiusTop: 'paramRadiusTop',
  radiusBottom: 'paramRadiusBottom',
  widthSegments: 'paramWidthSegments',
  heightSegments: 'paramHeightSegments',
  radialSegments: 'paramRadialSegments',
  tubularSegments: 'paramTubularSegments',
  length: 'paramLength',
  capSegments: 'paramCapSegments',
  segments: 'paramSegments',
  diameter: 'paramDiameter',
  bore: 'paramBore',
  outerDiameter: 'paramOuterDiameter',
  ballCount: 'paramBallCount',
  ballDiameter: 'paramBallDiameter',
  module: 'paramModule',
  teeth: 'paramTeeth',
  pressureAngle: 'paramPressureAngle',
  faceWidth: 'paramFaceWidth',
  keywayWidth: 'paramKeywayWidth',
  keywayDepth: 'paramKeywayDepth',
  helixAngle: 'paramHelixAngle',
  samplesPerFlank: 'paramSamplesPerFlank',
  rollerDiameter: 'paramRollerDiameter',
  thickness: 'paramThickness',
  size: 'paramSize',
  chamfer: 'paramChamfer',
  capStart: 'paramCapStart',
  capEnd: 'paramCapEnd',
  pitch: 'paramPitch',
  threadLength: 'paramThreadLength',
  segmentsPerTurn: 'paramSegmentsPerTurn',
  acrossFlats: 'paramAcrossFlats',
  nutHeight: 'paramNutHeight',
  washerInner: 'paramWasherInner',
  washerOuter: 'paramWasherOuter',
  washerThickness: 'paramWasherThickness',
}

/**
 * B3 机械形状的注册表默认值/上下限是场景米制；后台素材按项目类型单位录入，
 * 展示时乘以下面的单位系数（m=1 / cm=100 / mm=1000），保存时仍存素材单位。
 */
const MECHANICAL_SHAPES = new Set<ProceduralShape>([
  'involuteGear',
  'rack',
  'sprocket',
  'shaft',
  'extrusionProfile',
  'bearing',
])

const UNIT_FACTORS: Record<ProjectTypeView['unit'], number> = {
  m: 1,
  cm: 100,
  mm: 1000,
}

/** 这些可选尺寸在下面用带 ISO 默认提示的独立输入框渲染，避免通用参数区重复。 */
const DEDICATED_FASTENER_PARAM_KEYS = new Set([
  'acrossFlats',
  'nutHeight',
  'washerInner',
  'washerOuter',
  'washerThickness',
])

const SHAPE_LABEL_KEYS: Record<PrimitiveShape, AdminMessageKey> = {
  box: 'assetShapeBox',
  wedge: 'assetShapeWedge',
  sphere: 'assetShapeSphere',
  cylinder: 'assetShapeCylinder',
  cone: 'assetShapeCone',
  torus: 'assetShapeTorus',
  plane: 'assetShapePlane',
  capsule: 'assetShapeCapsule',
  roundedBox: 'assetShapeRoundedBox',
  trapezoidWall: 'assetShapeTrapezoidWall',
  cylinderWall: 'assetShapeCylinderWall',
  dome: 'assetShapeDome',
}

const PART_TYPE_LABEL_KEYS: Record<FastenerPartType, AdminMessageKey> = {
  bolt: 'fastenerPartTypeBolt',
  screw: 'fastenerPartTypeScrew',
  setScrew: 'fastenerPartTypeSetScrew',
  stud: 'fastenerPartTypeStud',
  nut: 'fastenerPartTypeNut',
  washer: 'fastenerPartTypeWasher',
}

const HEAD_TYPE_LABEL_KEYS: Record<FastenerHeadType, AdminMessageKey> = {
  hex: 'fastenerHeadTypeHex',
  socket: 'fastenerHeadTypeSocket',
  pan: 'fastenerHeadTypePan',
  countersunk: 'fastenerHeadTypeCountersunk',
  set: 'fastenerHeadTypeSet',
}

const THREAD_GRADE_LABEL_KEYS: Record<FastenerThreadGrade, AdminMessageKey> = {
  L0: 'fastenerThreadGradeL0',
  L1: 'fastenerThreadGradeL1',
}

interface AssetFormValues {
  key: string
  projectTypeId: string
  category: string
  kind: 'primitive' | 'procedural' | 'composite'
  shape: PrimitiveShape | ProceduralShape
  profile: RevolutionProfile
  series: ExtrusionSeries
  partType: FastenerPartType
  headType: FastenerHeadType
  threadGrade: FastenerThreadGrade
  params: Record<string, number>
  geometryJson: string
  materialId: string
  thumbnailUrl?: string | null
  triangleCount?: number | null
  familyKey: string
  variantParamsJson: string
  tags: string[]
  isActive: boolean
  sortOrder: number
}

type Editor = { mode: 'create' } | { mode: 'edit'; record: AssetPresetView } | null

interface AssetPresetPanelProps {
  registerTabAction?: TabActionRegister
}

const COMPOSITE_TEMPLATE = JSON.stringify(
  {
    kind: 'composite',
    nodes: [
      {
        id: 'n_root',
        name: '根节点',
        parentId: null,
        type: 'group',
        transform: {
          position: [0, 0, 0],
          rotation: [0, 0, 0, 1],
          scale: [1, 1, 1],
        },
      },
    ],
  },
  null,
  2,
)

function numericParams(
  params: Readonly<Record<string, number | null | undefined>>,
): Record<string, number> {
  const next: Record<string, number> = {}
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'number' && Number.isFinite(value)) next[key] = value
  }
  return next
}

/** 打开旧螺母/垫圈时把遗留 length 映射到新字段，避免编辑时丢高度/厚度。 */
function fastenerFormParams(geometry: AssetPresetView['geometry']): Record<string, number> {
  const params =
    geometry.kind === 'primitive' || geometry.kind === 'procedural'
      ? numericParams(geometry.params)
      : {}
  if (geometry.kind !== 'procedural' || geometry.shape !== 'threadedFastener') return params
  if (
    geometry.partType === 'nut' &&
    params.nutHeight === undefined &&
    params.length !== undefined
  ) {
    params.nutHeight = params.length
    delete params.length
  }
  if (
    geometry.partType === 'washer' &&
    params.washerThickness === undefined &&
    params.length !== undefined
  ) {
    params.washerThickness = params.length
    delete params.length
  }
  return params
}

/** 提交时去掉与 partType 冲突的遗留参数；空值由 schema/计划回落到 ISO 标准。 */
function sanitizeFastenerParams(
  params: Readonly<Record<string, number>>,
  partType: FastenerPartType,
  headType: FastenerHeadType,
): Record<string, number> {
  const next = { ...params }
  if (partType === 'nut') {
    delete next.length
    delete next.threadLength
    delete next.washerInner
    delete next.washerOuter
    delete next.washerThickness
  } else if (partType === 'washer') {
    delete next.length
    delete next.threadLength
    delete next.acrossFlats
    delete next.nutHeight
  } else if (partType === 'setScrew') {
    delete next.threadLength
    delete next.acrossFlats
    delete next.nutHeight
    delete next.washerInner
    delete next.washerOuter
    delete next.washerThickness
  } else {
    // 从螺母/垫圈切回螺栓/螺钉/螺柱时清掉不适用的尺寸。
    delete next.nutHeight
    delete next.washerInner
    delete next.washerOuter
    delete next.washerThickness
    if (partType === 'stud' || headType !== 'hex') delete next.acrossFlats
  }
  return next
}

export function AssetPresetPanel({ registerTabAction }: AssetPresetPanelProps) {
  const { message, modal } = App.useApp()
  const { messages: t, locale } = useAdminPreferences()
  const admin = useAdminProfile()
  const canWrite = hasPermission(admin.permissions, ADMIN_PERMISSIONS.LIBRARY_WRITE)
  const canReview = hasPermission(admin.permissions, ADMIN_PERMISSIONS.LIBRARY_REVIEW)

  const [form] = Form.useForm<AssetFormValues>()
  const kind = Form.useWatch('kind', form) ?? 'primitive'
  const shape = (Form.useWatch('shape', form) ?? 'box') as PrimitiveShape | ProceduralShape
  const partType = Form.useWatch('partType', form) as FastenerPartType | undefined
  const headType = Form.useWatch('headType', form) as FastenerHeadType | undefined
  const projectTypeId = Form.useWatch('projectTypeId', form)

  const [result, setResult] = useState<PaginatedData<AssetPresetView> | null>(null)
  const [projectTypes, setProjectTypes] = useState<ProjectTypeView[]>([])
  const [materials, setMaterials] = useState<MaterialView[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [editor, setEditor] = useState<Editor>(null)
  const [activeTab, setActiveTab] = useState<'basic' | 'translations'>('basic')
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all')
  const [reviewStatus, setReviewStatus] = useState<'all' | 'pending' | 'approved' | 'rejected'>(
    'all',
  )
  const [typeFilter, setTypeFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [query, setQuery] = useState('')
  const [familyFilter, setFamilyFilter] = useState('')
  const [groupFamilies, setGroupFamilies] = useState(false)
  const [deriveRecord, setDeriveRecord] = useState<AssetPresetView | null>(null)
  const [previewAsset, setPreviewAsset] = useState<AssetPresetView | null>(null)
  const [rejecting, setRejecting] = useState<AssetPresetView | null>(null)
  const [rejectNote, setRejectNote] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const [importOpen, setImportOpen] = useState(false)

  const activeProjectType = useMemo(
    () => projectTypes.find((type) => type.id === projectTypeId),
    [projectTypes, projectTypeId],
  )
  const assetUnitFactor = UNIT_FACTORS[activeProjectType?.unit ?? 'm']

  const defaultsForShape = useCallback(
    (proceduralShape: ProceduralShape) =>
      MECHANICAL_SHAPES.has(proceduralShape)
        ? scaleGeometryParams(
            proceduralShape,
            DEFAULT_PROCEDURAL_PARAMS[proceduralShape] as Record<string, number>,
            assetUnitFactor,
          )
        : { ...DEFAULT_PROCEDURAL_PARAMS[proceduralShape] },
    [assetUnitFactor],
  )

  const createAction = useMemo(
    () =>
      canWrite ? (
        <Button
          type="primary"
          onClick={() => {
            setDeriveRecord(null)
            setEditor({ mode: 'create' })
          }}
        >
          {t.createAsset}
        </Button>
      ) : null,
    [canWrite, t.createAsset],
  )

  useTabAction(registerTabAction, 'assets', createAction)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: String(DEFAULT_PAGE_LIMIT),
        status,
      })
      if (query.trim()) params.set('q', query.trim())
      if (typeFilter) params.set('projectTypeId', typeFilter)
      if (categoryFilter) params.set('category', categoryFilter)
      if (familyFilter.trim()) params.set('familyKey', familyFilter.trim())
      if (reviewStatus !== 'all') params.set('reviewStatus', reviewStatus)
      params.set('locale', locale)

      setResult(
        await apiFetch<PaginatedData<AssetPresetView>>(`/v1/admin/library/assets?${params}`),
      )
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.loadAssetsFailed)
    } finally {
      setLoading(false)
    }
  }, [
    page,
    status,
    reviewStatus,
    typeFilter,
    categoryFilter,
    familyFilter,
    query,
    message,
    locale,
    t.loadAssetsFailed,
  ])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    let active = true

    Promise.allSettled([
      apiFetch<PaginatedData<ProjectTypeView>>(
        '/v1/admin/project-types?page=1&limit=100&status=active',
      ),
      apiFetch<PaginatedData<MaterialView>>('/v1/admin/library/materials?page=1&limit=100'),
    ]).then(([typeResult, materialResult]) => {
      if (!active) return
      if (typeResult.status === 'fulfilled') setProjectTypes(typeResult.value.items)
      if (materialResult.status === 'fulfilled') setMaterials(materialResult.value.items)
    })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!editor) return

    setActiveTab('basic')
    form.resetFields()

    if (editor.mode === 'create') {
      if (deriveRecord) {
        form.setFieldsValue({
          projectTypeId: deriveRecord.projectTypeId ?? '',
          category: deriveRecord.category,
          kind: deriveRecord.kind,
          shape:
            deriveRecord.geometry.kind === 'primitive' ||
            deriveRecord.geometry.kind === 'procedural'
              ? deriveRecord.geometry.shape
              : 'box',
          profile:
            deriveRecord.geometry.kind === 'procedural' &&
            deriveRecord.geometry.shape === 'surfaceOfRevolution'
              ? deriveRecord.geometry.profile
              : DEFAULT_REVOLUTION_PROFILE,
          series:
            deriveRecord.geometry.kind === 'procedural' &&
            deriveRecord.geometry.shape === 'extrusionProfile'
              ? deriveRecord.geometry.series
              : '2020',
          partType:
            deriveRecord.geometry.kind === 'procedural' &&
            deriveRecord.geometry.shape === 'threadedFastener'
              ? (deriveRecord.geometry.partType ?? DEFAULT_FASTENER_PART_TYPE)
              : DEFAULT_FASTENER_PART_TYPE,
          headType:
            deriveRecord.geometry.kind === 'procedural' &&
            deriveRecord.geometry.shape === 'threadedFastener'
              ? (deriveRecord.geometry.headType ?? DEFAULT_FASTENER_HEAD_TYPE)
              : DEFAULT_FASTENER_HEAD_TYPE,
          threadGrade:
            deriveRecord.geometry.kind === 'procedural' &&
            deriveRecord.geometry.shape === 'threadedFastener'
              ? (deriveRecord.geometry.threadGrade ?? DEFAULT_FASTENER_THREAD_GRADE)
              : DEFAULT_FASTENER_THREAD_GRADE,
          params:
            deriveRecord.geometry.kind === 'primitive' ||
            deriveRecord.geometry.kind === 'procedural'
              ? fastenerFormParams(deriveRecord.geometry)
              : { ...DEFAULT_PRIMITIVE_PARAMS.box },
          geometryJson: JSON.stringify(deriveRecord.geometry, null, 2),
          materialId: deriveRecord.materialId ?? '',
          thumbnailUrl: deriveRecord.thumbnailUrl,
          triangleCount: deriveRecord.triangleCount,
          familyKey: deriveRecord.familyKey ?? '',
          variantParamsJson: JSON.stringify(deriveRecord.variantParams ?? {}, null, 2),
          tags: deriveRecord.tags,
          isActive: deriveRecord.isActive,
          sortOrder: deriveRecord.sortOrder,
        })
        return
      }
      form.setFieldsValue({
        kind: 'primitive',
        shape: 'box',
        profile: DEFAULT_REVOLUTION_PROFILE,
        series: '2020',
        partType: DEFAULT_FASTENER_PART_TYPE,
        headType: DEFAULT_FASTENER_HEAD_TYPE,
        threadGrade: DEFAULT_FASTENER_THREAD_GRADE,
        params: { ...DEFAULT_PRIMITIVE_PARAMS.box },
        geometryJson: COMPOSITE_TEMPLATE,
        familyKey: '',
        variantParamsJson: '{}',
        tags: [],
        isActive: true,
        sortOrder: 0,
      })
      return
    }

    const { record } = editor
    form.setFieldsValue({
      key: record.key,
      projectTypeId: record.projectTypeId ?? '',
      category: record.category,
      kind: record.kind,
      shape:
        record.geometry.kind === 'primitive' || record.geometry.kind === 'procedural'
          ? record.geometry.shape
          : 'box',
      profile:
        record.geometry.kind === 'procedural' && record.geometry.shape === 'surfaceOfRevolution'
          ? record.geometry.profile
          : DEFAULT_REVOLUTION_PROFILE,
      series:
        record.geometry.kind === 'procedural' && record.geometry.shape === 'extrusionProfile'
          ? record.geometry.series
          : '2020',
      partType:
        record.geometry.kind === 'procedural' && record.geometry.shape === 'threadedFastener'
          ? (record.geometry.partType ?? DEFAULT_FASTENER_PART_TYPE)
          : DEFAULT_FASTENER_PART_TYPE,
      headType:
        record.geometry.kind === 'procedural' && record.geometry.shape === 'threadedFastener'
          ? (record.geometry.headType ?? DEFAULT_FASTENER_HEAD_TYPE)
          : DEFAULT_FASTENER_HEAD_TYPE,
      threadGrade:
        record.geometry.kind === 'procedural' && record.geometry.shape === 'threadedFastener'
          ? (record.geometry.threadGrade ?? DEFAULT_FASTENER_THREAD_GRADE)
          : DEFAULT_FASTENER_THREAD_GRADE,
      params:
        record.geometry.kind === 'primitive' || record.geometry.kind === 'procedural'
          ? fastenerFormParams(record.geometry)
          : { ...DEFAULT_PRIMITIVE_PARAMS.box },
      geometryJson: JSON.stringify(record.geometry, null, 2),
      materialId: record.materialId ?? '',
      thumbnailUrl: record.thumbnailUrl,
      triangleCount: record.triangleCount,
      familyKey: record.familyKey ?? '',
      variantParamsJson: JSON.stringify(record.variantParams ?? {}, null, 2),
      tags: record.tags,
      isActive: record.isActive,
      sortOrder: record.sortOrder,
    })
  }, [editor, form, deriveRecord])

  const projectTypeMap = useMemo(
    () => new Map(projectTypes.map((type) => [type.id, type.name])),
    [projectTypes],
  )

  const materialMap = useMemo(
    () => new Map(materials.map((material) => [material.id, material.name])),
    [materials],
  )

  const materialById = useMemo(
    () => new Map(materials.map((material) => [material.id, material])),
    [materials],
  )

  const previewMaterial = useMemo(
    () => (previewAsset?.materialId ? materialById.get(previewAsset.materialId) : undefined),
    [previewAsset, materialById],
  )

  const categoryOptions = useMemo(() => {
    const selected = projectTypes.find((type) => type.id === projectTypeId)
    return (selected?.config.assetCategories ?? []).map((category) => ({
      value: category.key,
      label: `${category.name} (${category.key})`,
    }))
  }, [projectTypes, projectTypeId])

  const filterCategoryOptions = useMemo(
    () => collectAssetCategoryOptions(projectTypes, typeFilter || null),
    [projectTypes, typeFilter],
  )

  type AssetRow = AssetPresetView & { children?: AssetRow[] }

  const tableRows = useMemo<AssetRow[]>(() => {
    const items = result?.items ?? []
    if (!groupFamilies) return items

    const groups = new Map<string, AssetPresetView[]>()
    for (const item of items) {
      const key = item.familyKey
      if (!key) continue
      const list = groups.get(key) ?? []
      list.push(item)
      groups.set(key, list)
    }

    const groupedIds = new Set(
      Array.from(groups.values())
        .filter((list) => list.length > 1)
        .flatMap((list) => list.slice(1).map((item) => item.id)),
    )

    return items
      .filter((item) => !groupedIds.has(item.id))
      .map((item) => {
        const key = item.familyKey
        const list = key ? groups.get(key) : undefined
        if (!key || !list || list.length < 2) return item
        return { ...item, children: list.slice(1) }
      })
  }, [result, groupFamilies])

  const submit = async () => {
    let values: AssetFormValues
    try {
      values = await form.validateFields()
    } catch {
      return
    }

    let geometry: unknown
    if (values.kind === 'primitive') {
      geometry = {
        kind: 'primitive',
        shape: values.shape,
        params: values.params,
      }
    } else if (values.kind === 'procedural') {
      const partType = values.partType ?? DEFAULT_FASTENER_PART_TYPE
      const headType =
        partType === 'setScrew' ? 'set' : (values.headType ?? DEFAULT_FASTENER_HEAD_TYPE)
      geometry = {
        kind: 'procedural',
        shape: values.shape,
        params:
          values.shape === 'threadedFastener'
            ? sanitizeFastenerParams(numericParams(values.params), partType, headType)
            : values.params,
        ...(values.shape === 'surfaceOfRevolution'
          ? { profile: values.profile ?? DEFAULT_REVOLUTION_PROFILE }
          : {}),
        ...(values.shape === 'extrusionProfile' ? { series: values.series ?? '2020' } : {}),
        ...(values.shape === 'threadedFastener'
          ? {
              partType,
              headType,
              threadGrade: values.threadGrade ?? DEFAULT_FASTENER_THREAD_GRADE,
            }
          : {}),
      }
    } else {
      const parsed = parseJsonText(values.geometryJson)
      if (!parsed.ok) {
        form.setFields([{ name: 'geometryJson', errors: [parsed.message] }])
        return
      }
      geometry = parsed.value
    }

    const parsedGeometry = assetGeometrySchema.safeParse(geometry)
    if (!parsedGeometry.success) {
      const issue = parsedGeometry.error.issues[0]
      const field =
        values.kind === 'composite'
          ? 'geometryJson'
          : values.kind === 'procedural'
            ? 'params'
            : 'params'
      form.setFields([{ name: field, errors: [issue?.message ?? t.requestFailed] }])
      return
    }

    if (parsedGeometry.data.kind !== values.kind) {
      form.setFields([{ name: 'kind', errors: ['kind 必须与 geometry.kind 一致'] }])
      return
    }

    const parsedVariants = parseJsonText((values.variantParamsJson ?? '').trim() || '{}')
    if (!parsedVariants.ok) {
      form.setFields([{ name: 'variantParamsJson', errors: [parsedVariants.message] }])
      return
    }
    if (
      !parsedVariants.value ||
      typeof parsedVariants.value !== 'object' ||
      Array.isArray(parsedVariants.value)
    ) {
      form.setFields([{ name: 'variantParamsJson', errors: [t.assetVariantParamsInvalid] }])
      return
    }

    const base = {
      projectTypeId: values.projectTypeId || null,
      category: values.category.trim(),
      kind: values.kind,
      geometry: parsedGeometry.data,
      familyKey: values.familyKey?.trim() || null,
      variantParams: parsedVariants.value as Record<string, unknown>,
      materialId: values.materialId || null,
      thumbnailUrl: values.thumbnailUrl ?? null,
      triangleCount: values.triangleCount ?? null,
      tags: values.tags ?? [],
      isActive: values.isActive,
      sortOrder: values.sortOrder ?? 0,
    }

    setSaving(true)
    try {
      if (editor?.mode === 'edit') {
        const body: UpdateAssetPresetBody = { ...base, key: values.key.trim() }
        await apiFetch(`/v1/admin/library/assets/${editor.record.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        message.success(t.assetUpdated)
      } else {
        // 名称统一在「翻译内容」维护，创建时先用素材键兜底默认语言名称。
        const key = values.key.trim()
        const body: CreateAssetPresetBody = { ...base, key, name: key }
        await apiFetch('/v1/admin/library/assets', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        message.success(t.assetCreated)
      }

      setEditor(null)
      await load()
    } catch (caught) {
      if (caught instanceof ApiError) {
        applyFieldErrors(form, caught.fields)
        message.error(caught.message)
      } else {
        message.error(t.requestFailed)
      }
    } finally {
      setSaving(false)
    }
  }

  const applyReview = async (
    record: AssetPresetView,
    next: 'approved' | 'rejected',
    note?: string,
  ) => {
    if (next === 'rejected' && !note?.trim()) {
      message.error(t.assetReviewNoteRequired)
      return
    }

    setReviewing(true)
    try {
      await apiFetch(`/v1/admin/library/assets/${record.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          reviewStatus: next,
          ...(next === 'rejected' ? { reviewNote: note?.trim() } : {}),
        }),
      })
      message.success(next === 'approved' ? t.assetApprovedMessage : t.assetRejectedMessage)
      setRejecting(null)
      setRejectNote('')
      await load()
    } catch (caught) {
      message.error(caught instanceof ApiError ? caught.message : t.requestFailed)
    } finally {
      setReviewing(false)
    }
  }

  const approve = (record: AssetPresetView) => {
    modal.confirm({
      title: t.assetApproveAction,
      content: t.assetReviewApproveConfirm,
      okText: t.assetApproveAction,
      cancelText: t.cancel,
      onOk: () => applyReview(record, 'approved'),
    })
  }

  return (
    <div>
      <div className="oc-list-toolbar">
        <Input.Search
          allowClear
          placeholder={t.searchAssetsPlaceholder}
          onSearch={(value) => {
            setQuery(value)
            setPage(1)
          }}
        />
        <Select
          value={typeFilter}
          onChange={(value) => {
            setTypeFilter(value)
            if (
              categoryFilter &&
              !collectAssetCategoryOptions(projectTypes, value || null).some(
                (category) => category.key === categoryFilter,
              )
            ) {
              setCategoryFilter('')
            }
            setPage(1)
          }}
          options={[
            { value: '', label: t.allTypes },
            ...projectTypes.map((type) => ({ value: type.id, label: type.name })),
          ]}
        />
        <Select
          value={categoryFilter}
          onChange={(value) => {
            setCategoryFilter(value)
            setPage(1)
          }}
          options={[
            { value: '', label: t.allAssetCategories },
            ...filterCategoryOptions.map((category) => ({
              value: category.key,
              label: category.name,
            })),
          ]}
        />
        <Select
          value={status}
          onChange={(value) => {
            setStatus(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: t.all },
            { value: 'active', label: t.enabled },
            { value: 'inactive', label: t.disabled },
          ]}
        />
        <Select
          value={reviewStatus}
          onChange={(value) => {
            setReviewStatus(value)
            setPage(1)
          }}
          options={[
            { value: 'all', label: `${t.assetReviewStatusLabel}: ${t.all}` },
            { value: 'pending', label: t.assetReviewPending },
            { value: 'approved', label: t.assetReviewApproved },
            { value: 'rejected', label: t.assetReviewRejected },
          ]}
        />
        <Input.Search
          allowClear
          placeholder={t.assetFamilyFilterPlaceholder}
          onSearch={(value) => {
            setFamilyFilter(value)
            setPage(1)
          }}
        />
        <Space size={6}>
          <Switch checked={groupFamilies} onChange={setGroupFamilies} />
          <Typography.Text>{t.assetGroupByFamily}</Typography.Text>
        </Space>
        {canWrite ? (
          <Button onClick={() => setImportOpen(true)}>{t.assetImportAction}</Button>
        ) : null}
      </div>

      <AdminTable<AssetRow>
        rowKey="id"
        loading={loading}
        dataSource={tableRows}
        pagination={{
          current: page,
          pageSize: DEFAULT_PAGE_LIMIT,
          total: result?.pagination.total ?? 0,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: t.assetThumbnailLabel,
            key: 'thumbnail',
            width: 76,
            align: 'center',
            render: (_, record) => (
              <ThumbnailCell src={record.thumbnailUrl} width={60} height={54} fit="contain" />
            ),
          },
          {
            title: t.assetNameLabel,
            dataIndex: 'name',
            width: 320,
            render: (name: string, record) => (
              <Space orientation="vertical" size={0}>
                <Typography.Text strong>{name}</Typography.Text>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                  {record.key}
                </Typography.Text>
                {record.familyKey ? (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {t.assetFamilyKeyLabel}: {record.familyKey}
                  </Typography.Text>
                ) : null}
              </Space>
            ),
          },
          {
            title: t.selectProjectType,
            dataIndex: 'projectTypeId',
            width: 140,
            render: (value: string | null) =>
              value ? (projectTypeMap.get(value) ?? value) : t.globalScope,
          },
          { title: t.assetCategoryLabel, dataIndex: 'category', width: 120 },
          {
            title: t.assetSourceLabel,
            dataIndex: 'isSystem',
            width: 100,
            render: (isSystem: boolean) => (
              <Tag color={isSystem ? 'default' : 'geekblue'}>
                {isSystem ? t.assetSourceSystem : t.assetSourceUser}
              </Tag>
            ),
          },
          {
            title: t.assetReviewStatusLabel,
            dataIndex: 'reviewStatus',
            width: 110,
            render: (value: AssetPresetView['reviewStatus']) => {
              const map = {
                pending: { color: 'warning', label: t.assetReviewPending },
                approved: { color: 'success', label: t.assetReviewApproved },
                rejected: { color: 'error', label: t.assetReviewRejected },
              } as const
              const item = map[value]
              return <Tag color={item.color}>{item.label}</Tag>
            },
          },
          {
            title: t.assetKindLabel,
            dataIndex: 'kind',
            width: 110,
            render: (value: 'primitive' | 'procedural' | 'composite') => (
              <Tag
                color={value === 'primitive' ? 'blue' : value === 'procedural' ? 'cyan' : 'purple'}
              >
                {value === 'primitive'
                  ? t.assetKindPrimitive
                  : value === 'procedural'
                    ? t.assetKindProcedural
                    : t.assetKindComposite}
              </Tag>
            ),
          },
          {
            title: t.assetMaterialLabel,
            dataIndex: 'materialId',
            width: 140,
            render: (value: string | null) => (value ? (materialMap.get(value) ?? value) : '—'),
          },
          {
            title: t.assetMetricsLabel,
            key: 'metrics',
            width: 150,
            render: (_, record) => (
              <div style={{ fontSize: 12, lineHeight: 1.5 }}>
                <div>
                  {t.assetMetricNodes.replace('{count}', String(record.metrics?.nodes ?? '—'))}
                </div>
                <div>
                  {t.assetMetricTriangles.replace(
                    '{count}',
                    String(record.metrics?.triangles ?? record.triangleCount ?? '—'),
                  )}
                </div>
                <div>
                  {t.assetMetricMaterials.replace(
                    '{count}',
                    String(record.metrics?.materials ?? '—'),
                  )}
                </div>
              </div>
            ),
          },
          {
            title: t.status,
            dataIndex: 'isActive',
            width: 90,
            render: (isActive: boolean) => (
              <Tag color={isActive ? 'success' : 'default'} title={t.assetUnpublishHint}>
                {isActive ? t.enabled : t.disabled}
              </Tag>
            ),
          },
          { title: t.assetSortLabel, dataIndex: 'sortOrder', width: 80 },
          {
            title: t.translationCoverage,
            key: 'translations',
            width: 120,
            render: (_, record) => (
              <Tag
                color={
                  record.translations.translated >= record.translations.total
                    ? 'success'
                    : 'warning'
                }
              >
                {record.translations.translated}/{record.translations.total}
              </Tag>
            ),
          },
          {
            title: t.projectUpdatedAt,
            dataIndex: 'updatedAt',
            width: 180,
            render: (value: string) => new Date(value).toLocaleString(locale),
          },
          {
            title: t.actions,
            key: 'actions',
            ...FIXED_ACTIONS_COLUMN,
            render: (_: unknown, record: AssetPresetView) => (
              <Space size={0}>
                <Button type="link" size="small" onClick={() => setPreviewAsset(record)}>
                  {t.assetPreviewAction}
                </Button>
                {canWrite ? (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => setEditor({ mode: 'edit', record })}
                  >
                    {t.edit}
                  </Button>
                ) : null}
                {canWrite ? (
                  <Button
                    type="link"
                    size="small"
                    onClick={() => {
                      setDeriveRecord(record)
                      setEditor({ mode: 'create' })
                    }}
                  >
                    {t.assetDeriveAction}
                  </Button>
                ) : null}
                {canReview && !record.isSystem && record.reviewStatus !== 'approved' ? (
                  <Button type="link" size="small" onClick={() => approve(record)}>
                    {t.assetApproveAction}
                  </Button>
                ) : null}
                {canReview && !record.isSystem && record.reviewStatus !== 'rejected' ? (
                  <Button
                    type="link"
                    size="small"
                    danger
                    onClick={() => {
                      setRejectNote('')
                      setRejecting(record)
                    }}
                  >
                    {t.assetRejectAction}
                  </Button>
                ) : null}
              </Space>
            ),
          },
        ]}
      />

      <Drawer
        title={editor?.mode === 'edit' ? t.editAsset : t.createAsset}
        open={editor !== null}
        size={1000}
        styles={{ body: { paddingTop: 0, paddingBottom: 0 } }}
        onClose={() => setEditor(null)}
        destroyOnHidden
        footer={
          activeTab === 'basic' ? (
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <Button onClick={() => setEditor(null)}>{t.cancel}</Button>
              <Button type="primary" loading={saving} onClick={() => void submit()}>
                {t.save}
              </Button>
            </div>
          ) : null
        }
      >
        <Tabs
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key as 'basic' | 'translations')}
          items={[
            {
              key: 'basic',
              label: t.basicContentTab,
              children: (
                <Form<AssetFormValues> form={form} layout="vertical" requiredMark={false}>
                  {editor?.mode === 'edit' ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        margin: '12px 0',
                        flexWrap: 'wrap',
                      }}
                    >
                      <Space wrap size={[4, 4]}>
                        <Tag>
                          {t.assetMetricNodes.replace(
                            '{count}',
                            String(editor.record.metrics?.nodes ?? '—'),
                          )}
                        </Tag>
                        <Tag>
                          {t.assetMetricTriangles.replace(
                            '{count}',
                            String(
                              editor.record.metrics?.triangles ??
                                editor.record.triangleCount ??
                                '—',
                            ),
                          )}
                        </Tag>
                        <Tag>
                          {t.assetMetricMaterials.replace(
                            '{count}',
                            String(editor.record.metrics?.materials ?? '—'),
                          )}
                        </Tag>
                      </Space>
                      <Button size="small" onClick={() => setPreviewAsset(editor.record)}>
                        {t.assetPreviewAction}
                      </Button>
                    </div>
                  ) : null}
                  <div className="oc-user-editor__grid" style={{ marginBottom: 12 }}>
                    <Form.Item
                      name="thumbnailUrl"
                      label={t.assetThumbnailLabel}
                      tooltip={t.uploadHint}
                    >
                      <ThumbnailUpload showHint={false} />
                    </Form.Item>
                    <Form.Item name="isActive" label={t.status} valuePropName="checked">
                      <Switch checkedChildren={t.enabled} unCheckedChildren={t.disabled} />
                    </Form.Item>
                    <Form.Item name="sortOrder" label={t.assetSortLabel}>
                      <InputNumber min={0} max={9999} style={{ width: '100%' }} />
                    </Form.Item>
                  </div>

                  <div className="oc-user-editor__grid">
                    <Form.Item
                      name="key"
                      label={t.assetKeyLabel}
                      rules={[
                        { required: true, message: t.requiredField },
                        { pattern: /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,79}$/, message: t.assetKeyLabel },
                      ]}
                    >
                      <Input maxLength={80} />
                    </Form.Item>
                    <Form.Item name="projectTypeId" label={t.selectProjectType}>
                      <Select
                        options={[
                          { value: '', label: t.globalScope },
                          ...projectTypes.map((type) => ({ value: type.id, label: type.name })),
                        ]}
                        onChange={(value: string) => {
                          const nextType = projectTypes.find((type) => type.id === value)
                          const nextFactor = UNIT_FACTORS[nextType?.unit ?? 'm']
                          if (
                            kind === 'procedural' &&
                            MECHANICAL_SHAPES.has(shape as ProceduralShape) &&
                            nextFactor !== assetUnitFactor
                          ) {
                            const current = (form.getFieldValue('params') ?? {}) as Record<
                              string,
                              number
                            >
                            form.setFieldValue(
                              'params',
                              scaleGeometryParams(shape, current, nextFactor / assetUnitFactor),
                            )
                          }
                        }}
                      />
                    </Form.Item>
                    <Form.Item
                      name="category"
                      label={t.assetCategoryLabel}
                      rules={[{ required: true, message: t.requiredField }]}
                    >
                      <AutoComplete options={categoryOptions} placeholder={t.assetCategoryLabel} />
                    </Form.Item>
                    <Form.Item name="materialId" label={t.assetMaterialLabel}>
                      <Select
                        allowClear
                        options={materials.map((material) => ({
                          value: material.id,
                          label: `${material.name} (${material.key})`,
                        }))}
                      />
                    </Form.Item>
                    <Form.Item name="triangleCount" label={t.assetTriangleLabel}>
                      <InputNumber min={0} style={{ width: '100%' }} />
                    </Form.Item>
                    <Form.Item name="tags" label={t.assetTagsLabel}>
                      <Select mode="tags" tokenSeparators={[',']} />
                    </Form.Item>
                    <Form.Item name="familyKey" label={t.assetFamilyKeyLabel}>
                      <Input placeholder="industrial.fasteners.hex_bolt" />
                    </Form.Item>
                    <Form.Item
                      name="variantParamsJson"
                      label={t.assetVariantParamsLabel}
                      style={{ gridColumn: '1 / -1' }}
                    >
                      <Input.TextArea rows={3} style={{ fontFamily: 'monospace' }} />
                    </Form.Item>
                    <Form.Item name="kind" label={t.assetKindLabel}>
                      <Select
                        options={[
                          { value: 'primitive', label: t.assetKindPrimitive },
                          { value: 'procedural', label: t.assetKindProcedural },
                          { value: 'composite', label: t.assetKindComposite },
                        ]}
                        onChange={(value: 'primitive' | 'procedural' | 'composite') => {
                          form.setFieldValue('profile', DEFAULT_REVOLUTION_PROFILE)
                          form.setFieldValue(
                            'shape',
                            value === 'procedural' ? PROCEDURAL_SHAPES[0] : 'box',
                          )
                          form.setFieldValue(
                            'params',
                            value === 'procedural'
                              ? { ...DEFAULT_PROCEDURAL_PARAMS[PROCEDURAL_SHAPES[0]] }
                              : { ...DEFAULT_PRIMITIVE_PARAMS.box },
                          )
                        }}
                      />
                    </Form.Item>
                    {kind === 'primitive' || kind === 'procedural' ? (
                      <Form.Item name="shape" label={t.assetShapeLabel}>
                        <Select<PrimitiveShape | ProceduralShape>
                          options={
                            kind === 'primitive'
                              ? PRIMITIVE_SHAPES.map((value) => ({
                                  value,
                                  label: t[SHAPE_LABEL_KEYS[value]],
                                }))
                              : ASSET_PROCEDURAL_SHAPES.map((value) => ({
                                  value,
                                  label: getGeometryDefinition(value)?.label ?? value,
                                }))
                          }
                          onChange={(value: PrimitiveShape | ProceduralShape) => {
                            form.setFieldValue('shape', value)
                            form.setFieldValue('profile', DEFAULT_REVOLUTION_PROFILE)
                            form.setFieldValue('series', '2020')
                            form.setFieldValue('partType', DEFAULT_FASTENER_PART_TYPE)
                            form.setFieldValue('headType', DEFAULT_FASTENER_HEAD_TYPE)
                            form.setFieldValue('threadGrade', DEFAULT_FASTENER_THREAD_GRADE)
                            form.setFieldValue(
                              'params',
                              kind === 'primitive'
                                ? { ...DEFAULT_PRIMITIVE_PARAMS[value as PrimitiveShape] }
                                : defaultsForShape(value as ProceduralShape),
                            )
                          }}
                        />
                      </Form.Item>
                    ) : null}
                  </div>

                  {kind === 'primitive' || kind === 'procedural' ? (
                    <>
                      {kind === 'procedural' && shape === 'surfaceOfRevolution' ? (
                        <Form.Item name="profile" label={t.assetSurfaceProfileLabel}>
                          <Select
                            options={REVOLUTION_PROFILES.map((value) => ({
                              value,
                              label: value,
                            }))}
                          />
                        </Form.Item>
                      ) : null}
                      {kind === 'procedural' && shape === 'extrusionProfile' ? (
                        <Form.Item name="series" label={t.assetExtrusionSeriesLabel}>
                          <Select
                            options={EXTRUSION_SERIES.map((value) => ({
                              value,
                              label: value,
                            }))}
                            onChange={(value: ExtrusionSeries) => {
                              form.setFieldValue('params', {
                                ...(form.getFieldValue('params') ?? {}),
                                // 系列标称尺寸固定为毫米，转成素材单位后写回表单。
                                size: (EXTRUSION_SERIES_SPECS[value].size / 1000) * assetUnitFactor,
                              })
                            }}
                          />
                        </Form.Item>
                      ) : null}
                      {kind === 'procedural' && shape === 'threadedFastener' ? (
                        <>
                          <Form.Item name="partType" label={t.assetFastenerPartTypeLabel}>
                            <Select
                              options={FASTENER_PART_TYPES.map((value) => ({
                                value,
                                label: t[PART_TYPE_LABEL_KEYS[value]],
                              }))}
                              onChange={(value: FastenerPartType) => {
                                const current = (form.getFieldValue('params') ?? {}) as Record<
                                  string,
                                  number
                                >
                                const next = { ...current }
                                if (value === 'nut' || value === 'washer') {
                                  delete next.length
                                } else if (typeof next.length !== 'number') {
                                  next.length = DEFAULT_PROCEDURAL_PARAMS.threadedFastener.length
                                }
                                form.setFieldValue('params', next)
                                form.setFieldValue(
                                  'headType',
                                  value === 'setScrew'
                                    ? 'set'
                                    : value === 'nut' || value === 'washer' || headType === 'set'
                                      ? DEFAULT_FASTENER_HEAD_TYPE
                                      : (headType ?? DEFAULT_FASTENER_HEAD_TYPE),
                                )
                              }}
                            />
                          </Form.Item>
                          <Form.Item name="headType" label={t.assetFastenerHeadTypeLabel}>
                            <Select
                              disabled={
                                partType === 'nut' ||
                                partType === 'washer' ||
                                partType === 'setScrew'
                              }
                              options={FASTENER_HEAD_TYPES.map((value) => ({
                                value,
                                label: t[HEAD_TYPE_LABEL_KEYS[value]],
                              }))}
                            />
                          </Form.Item>
                          <Form.Item name="threadGrade" label={t.assetFastenerThreadGradeLabel}>
                            <Select
                              options={FASTENER_THREAD_GRADES.map((value) => ({
                                value,
                                label: t[THREAD_GRADE_LABEL_KEYS[value]],
                              }))}
                            />
                          </Form.Item>
                        </>
                      ) : null}

                      <div className="oc-user-editor__grid">
                        {(getGeometryDefinition(shape)?.params ?? [])
                          .filter((param) => {
                            if (param.hidden) return false
                            if (
                              shape === 'threadedFastener' &&
                              DEDICATED_FASTENER_PARAM_KEYS.has(param.key)
                            ) {
                              return false
                            }
                            const visible =
                              shape === 'threadedFastener'
                                ? visibleFastenerParamKeys(partType ?? null, headType ?? null)
                                : null
                            return !visible || visible.has(param.key)
                          })
                          .map((param) => {
                            const unitFactor =
                              MECHANICAL_SHAPES.has(shape as ProceduralShape) &&
                              param.valueType === 'length'
                                ? assetUnitFactor
                                : 1
                            return (
                              <Form.Item
                                key={param.key}
                                name={['params', param.key]}
                                label={
                                  PARAM_LABEL_KEYS[param.key]
                                    ? t[PARAM_LABEL_KEYS[param.key] as AdminMessageKey]
                                    : param.label
                                }
                                rules={[{ required: param.required, message: t.requiredField }]}
                              >
                                <InputNumber
                                  min={param.min * unitFactor}
                                  max={param.max * unitFactor}
                                  step={param.step * unitFactor}
                                  precision={param.integer ? 0 : undefined}
                                  style={{ width: '100%' }}
                                />
                              </Form.Item>
                            )
                          })}
                      </div>

                      {shape === 'threadedFastener' &&
                      (partType === 'nut' ||
                        (headType === 'hex' && (partType === 'bolt' || partType === 'screw'))) ? (
                        <div className="oc-user-editor__grid">
                          <Form.Item name={['params', 'acrossFlats']} label={t.paramAcrossFlats}>
                            <InputNumber
                              min={0.001}
                              max={10000}
                              step={0.1}
                              placeholder={t.fastenerIsoDefaultHint}
                              style={{ width: '100%' }}
                            />
                          </Form.Item>
                          {partType === 'nut' ? (
                            <Form.Item name={['params', 'nutHeight']} label={t.paramNutHeight}>
                              <InputNumber
                                min={0.001}
                                max={10000}
                                step={0.1}
                                placeholder={t.fastenerIsoDefaultHint}
                                style={{ width: '100%' }}
                              />
                            </Form.Item>
                          ) : null}
                        </div>
                      ) : null}

                      {shape === 'threadedFastener' && partType === 'washer' ? (
                        <div className="oc-user-editor__grid">
                          <Form.Item name={['params', 'washerInner']} label={t.paramWasherInner}>
                            <InputNumber
                              min={0.001}
                              max={10000}
                              step={0.1}
                              placeholder={t.fastenerIsoDefaultHint}
                              style={{ width: '100%' }}
                            />
                          </Form.Item>
                          <Form.Item name={['params', 'washerOuter']} label={t.paramWasherOuter}>
                            <InputNumber
                              min={0.001}
                              max={10000}
                              step={0.1}
                              placeholder={t.fastenerIsoDefaultHint}
                              style={{ width: '100%' }}
                            />
                          </Form.Item>
                          <Form.Item
                            name={['params', 'washerThickness']}
                            label={t.paramWasherThickness}
                          >
                            <InputNumber
                              min={0.001}
                              max={10000}
                              step={0.1}
                              placeholder={t.fastenerIsoDefaultHint}
                              style={{ width: '100%' }}
                            />
                          </Form.Item>
                        </div>
                      ) : null}
                    </>
                  ) : (
                    <Form.Item
                      name="geometryJson"
                      label={t.assetGeometryJsonLabel}
                      tooltip={t.assetGeometryJsonHint}
                      rules={[{ required: true, message: t.requiredField }]}
                    >
                      <Input.TextArea rows={12} spellCheck={false} className="oc-json-textarea" />
                    </Form.Item>
                  )}
                </Form>
              ),
            },
            {
              key: 'translations',
              label: t.translationContentTab,
              children: (
                <TranslationMatrixEditor
                  entity="asset_preset"
                  entityId={editor?.mode === 'edit' ? editor.record.id : null}
                  canWrite={canWrite}
                />
              ),
            },
          ]}
        />
      </Drawer>

      {previewAsset ? (
        <AssetPreviewModal
          asset={previewAsset}
          material={previewMaterial}
          onClose={() => setPreviewAsset(null)}
        />
      ) : null}

      <AssetImportModal
        open={importOpen}
        materials={materials}
        onClose={() => setImportOpen(false)}
        onImported={() => void load()}
      />

      <Modal
        open={rejecting !== null}
        title={t.assetReviewRejectTitle}
        okText={t.assetRejectAction}
        cancelText={t.cancel}
        okButtonProps={{ danger: true, disabled: !rejectNote.trim() }}
        confirmLoading={reviewing}
        onCancel={() => setRejecting(null)}
        onOk={() => {
          if (!rejecting) return
          void applyReview(rejecting, 'rejected', rejectNote)
        }}
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary" style={{ marginTop: 0 }}>
          {t.assetReviewNotePlaceholder}
        </Typography.Paragraph>
        <Typography.Paragraph type="warning" style={{ marginTop: 0, fontSize: 12 }}>
          {t.assetRejectDeactivateHint}
        </Typography.Paragraph>
        <Input.TextArea
          rows={4}
          maxLength={500}
          showCount
          value={rejectNote}
          status={rejectNote.trim() ? undefined : 'error'}
          placeholder={t.assetReviewNoteLabel}
          onChange={(event) => setRejectNote(event.target.value)}
        />
        {!rejectNote.trim() ? (
          <Typography.Text type="danger" style={{ fontSize: 12 }}>
            {t.assetReviewNoteRequired}
          </Typography.Text>
        ) : null}
      </Modal>
    </div>
  )
}
