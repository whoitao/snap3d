/**
 * C4：首期内容包 manifest 导入核心。
 *
 * - 校验 schema、14 语言名称/标签、项目类型分类白名单、材质目录、节点/三角面预算。
 * - 以 `asset_presets.key` 为稳定键：不存在则新增，存在且属于系统/手工素材则更新，
 *   内容完全一致则 unchanged；用户通过编辑器保存的素材（created_by 非空）拒绝覆盖。
 * - 默认 dry-run；`apply=true` 时全量校验通过后在同一事务内写入，任何一件失败都不写库。
 * - 更新时保留 `isActive` 与 `thumbnailUrl`（缩略图由后台浏览器侧补生成）。
 */
import {
  ASSET_MANIFEST_LOCALES,
  assetManifestEntrySchema,
  computeAssetMetrics,
  materialParamsSchema,
  materializeAssetManifestGeometry,
  parseProjectTypeConfig,
  type AssetAnchors,
  type AssetBbox,
  type AssetKind,
  type AssetGeometry,
  type AssetManifestEntry,
  type AssetManifestImportResult,
  type AssetManifestItemError,
  type AssetManifestItemResult,
  type AssetMetrics,
  type CompositeNodeMaterial,
} from '@snap3d/shared'
import { eq, inArray, sql } from 'drizzle-orm'

import type { Database } from './client'
import { assetPresetTranslations, assetPresets, languages, materials, projectTypes } from './schema'

const MAX_NODES = 200
const MAX_TRIANGLES = 20_000

interface ExistingAsset {
  id: string
  key: string
  projectTypeId: string | null
  category: string
  kind: string
  geometry: unknown
  materialId: string | null
  familyKey: string | null
  variantParams: unknown
  tags: string[]
  sortOrder: number
  source: string
  isSystem: boolean
  reviewStatus: string
  createdBy: string | null
  bbox: unknown
  anchors: unknown
  metrics: unknown
  triangleCount: number | null
}

interface ManifestPlan {
  key: string
  action: AssetManifestItemResult['action']
  id?: string
  errors: AssetManifestItemError[]
  entry?: AssetManifestEntry
  values?: {
    projectTypeId: string
    category: string
    kind: AssetKind
    geometry: AssetGeometry
    materialId: string
    familyKey: string | null
    variantParams: Record<string, unknown>
    tags: string[]
    sortOrder: number
    source: 'system' | 'manual'
    bbox: AssetBbox
    anchors: AssetAnchors
    metrics: AssetMetrics
    triangleCount: number
  }
}

function toItemErrors(error: { issues: Array<{ path: PropertyKey[]; message: string }> }) {
  return error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }))
}

/** JSONB 会按 key 重排，比较几何/元数据时必须忽略对象 key 顺序。 */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`
  const record = value as Record<string, unknown>
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
    .join(',')}}`
}

function sameJson(a: unknown, b: unknown): boolean {
  return canonicalJson(a ?? null) === canonicalJson(b ?? null)
}

function sameTags(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((tag, index) => tag === b[index])
}

function rawKey(input: unknown): string {
  if (input && typeof input === 'object' && typeof (input as { key?: unknown }).key === 'string') {
    return (input as { key: string }).key
  }
  return '#invalid'
}

/**
 * @param db 数据库连接（或事务）
 * @param manifests 未解析的 manifest JSON 数组
 * @param apply false 时只做校验和差异计算
 */
export async function importAssetManifests(
  db: Database,
  manifests: unknown[],
  apply = false,
): Promise<AssetManifestImportResult> {
  const [projectTypeRows, materialRows, languageRows] = await Promise.all([
    db
      .select({ id: projectTypes.id, code: projectTypes.code, config: projectTypes.config })
      .from(projectTypes),
    db
      .select({
        id: materials.id,
        key: materials.key,
        params: materials.params,
        isActive: materials.isActive,
      })
      .from(materials),
    db.select({ code: languages.code, isDefault: languages.isDefault }).from(languages),
  ])

  const projectTypeByCode = new Map(projectTypeRows.map((row) => [row.code, row]))
  const materialByKey = new Map(
    materialRows.filter((row) => row.key).map((row) => [row.key as string, row] as const),
  )
  const languageCodes = new Set(languageRows.map((row) => row.code))
  const defaultLocale =
    languageRows.find((row) => row.isDefault)?.code ?? languageRows[0]?.code ?? 'zh-CN'

  const parsed: Array<{
    key: string
    entry?: AssetManifestEntry
    errors: AssetManifestItemError[]
  }> = []
  const seenKeys = new Set<string>()

  for (const raw of manifests) {
    const key = rawKey(raw)
    const result = assetManifestEntrySchema.safeParse(raw)
    if (!result.success) {
      parsed.push({ key, errors: toItemErrors(result.error) })
      continue
    }

    const entry = result.data
    const errors: AssetManifestItemError[] = []
    if (seenKeys.has(entry.key)) {
      errors.push({ path: 'key', message: `本批次内 key 重复：${entry.key}` })
    }
    seenKeys.add(entry.key)

    for (const locale of ASSET_MANIFEST_LOCALES) {
      if (!languageCodes.has(locale)) {
        errors.push({ path: `name.${locale}`, message: `数据库缺少语言 ${locale}` })
      }
    }

    const projectType = projectTypeByCode.get(entry.projectType)
    if (!projectType) {
      errors.push({ path: 'projectType', message: `项目类型 ${entry.projectType} 不存在` })
    } else {
      const categories = parseProjectTypeConfig(projectType.config).assetCategories.map(
        (item) => item.key,
      )
      if (!categories.includes(entry.category)) {
        errors.push({
          path: 'category',
          message: `分类 ${entry.category} 不在 ${entry.projectType} 白名单内`,
        })
      }
    }

    const referencedKeys = new Set<string>([entry.materialKey])
    if (entry.geometry.kind === 'composite') {
      for (const node of entry.geometry.nodes) {
        if (node.materialKey) referencedKeys.add(node.materialKey)
      }
    }
    for (const materialKey of referencedKeys) {
      const material = materialByKey.get(materialKey)
      if (!material) {
        errors.push({ path: 'materialKey', message: `材质 ${materialKey} 不存在` })
      } else if (!material.isActive) {
        errors.push({ path: 'materialKey', message: `材质 ${materialKey} 已停用` })
      }
    }

    parsed.push({ key: entry.key, entry, errors })
  }

  const keys = parsed.map((item) => item.key).filter((key) => key !== '#invalid')
  const existingRows =
    keys.length > 0
      ? ((await db
          .select({
            id: assetPresets.id,
            key: assetPresets.key,
            projectTypeId: assetPresets.projectTypeId,
            category: assetPresets.category,
            kind: assetPresets.kind,
            geometry: assetPresets.geometry,
            materialId: assetPresets.materialId,
            familyKey: assetPresets.familyKey,
            variantParams: assetPresets.variantParams,
            tags: assetPresets.tags,
            sortOrder: assetPresets.sortOrder,
            source: assetPresets.source,
            isSystem: assetPresets.isSystem,
            reviewStatus: assetPresets.reviewStatus,
            createdBy: assetPresets.createdBy,
            bbox: assetPresets.bbox,
            anchors: assetPresets.anchors,
            metrics: assetPresets.metrics,
            triangleCount: assetPresets.triangleCount,
          })
          .from(assetPresets)
          .where(inArray(assetPresets.key, keys))) as ExistingAsset[])
      : []

  const existingByKey = new Map(existingRows.map((row) => [row.key, row]))
  const existingIds = existingRows.map((row) => row.id)
  const translationRows =
    existingIds.length > 0
      ? await db
          .select({
            assetPresetId: assetPresetTranslations.assetPresetId,
            locale: assetPresetTranslations.locale,
            name: assetPresetTranslations.name,
          })
          .from(assetPresetTranslations)
          .where(inArray(assetPresetTranslations.assetPresetId, existingIds))
      : []
  const translationsByAsset = new Map<string, Map<string, string>>()
  for (const row of translationRows) {
    const map = translationsByAsset.get(row.assetPresetId) ?? new Map<string, string>()
    map.set(row.locale, row.name)
    translationsByAsset.set(row.assetPresetId, map)
  }

  const plans: ManifestPlan[] = parsed.map(({ key, entry, errors: initialErrors }) => {
    const errors = [...initialErrors]
    if (!entry) return { key, action: 'error', errors }

    const projectType = projectTypeByCode.get(entry.projectType)
    const material = materialByKey.get(entry.materialKey)
    const existing = existingByKey.get(entry.key)

    if (existing && (!existing.isSystem || existing.createdBy)) {
      errors.push({
        path: 'key',
        message: `key 已被用户素材占用（${existing.id}），拒绝覆盖`,
      })
    }

    if (!projectType || !material) return { key: entry.key, action: 'error', errors }

    const materialParams = materialParamsSchema.safeParse(material.params)
    if (!materialParams.success) {
      errors.push({
        path: 'materialKey',
        message: `材质 ${entry.materialKey} 参数无效：${materialParams.error.issues[0]?.message ?? '未知错误'}`,
      })
      return { key: entry.key, action: 'error', errors }
    }

    const topMaterial = { name: entry.materialKey, ...materialParams.data }

    let geometry: AssetGeometry
    try {
      geometry = materializeAssetManifestGeometry(entry.geometry, (key) => {
        const row = materialByKey.get(key)
        if (!row) return null
        const params = materialParamsSchema.safeParse(row.params)
        if (!params.success) return null
        return { name: key, ...params.data } satisfies CompositeNodeMaterial
      })
    } catch (error) {
      const zodError = error as {
        issues?: Array<{ path: PropertyKey[]; message: string }>
      }
      errors.push(
        ...(Array.isArray(zodError.issues)
          ? toItemErrors({ issues: zodError.issues })
          : [{ path: 'geometry', message: '几何校验失败' }]),
      )
      return { key: entry.key, action: 'error', errors }
    }

    const meta = computeAssetMetrics(geometry, topMaterial)
    const config = parseProjectTypeConfig(projectType.config)
    const maxNodes = Math.min(MAX_NODES, config.sceneLimits.maxNodes)
    const maxTriangles = Math.min(MAX_TRIANGLES, config.sceneLimits.maxTriangles)

    if (meta.metrics.nodes > maxNodes) {
      errors.push({
        path: 'geometry.nodes',
        message: `节点数 ${meta.metrics.nodes} 超过上限 ${maxNodes}`,
      })
    }
    if (meta.metrics.triangles > maxTriangles) {
      errors.push({
        path: 'geometry',
        message: `三角面 ${meta.metrics.triangles} 超过上限 ${maxTriangles}`,
      })
    }
    if (errors.length > 0) return { key: entry.key, action: 'error', errors }

    const values: NonNullable<ManifestPlan['values']> = {
      projectTypeId: projectType.id,
      category: entry.category,
      kind: geometry.kind,
      geometry,
      materialId: material.id,
      familyKey: entry.familyKey,
      variantParams: entry.variantParams,
      tags: entry.tags[defaultLocale] ?? entry.tags['zh-CN'] ?? Object.values(entry.tags)[0],
      sortOrder: entry.sortOrder,
      source: entry.source,
      bbox: meta.bbox,
      anchors: meta.anchors,
      metrics: meta.metrics,
      triangleCount: meta.metrics.triangles,
    }

    if (!existing) return { key: entry.key, action: 'create', entry, values, errors }

    const existingTranslations = translationsByAsset.get(existing.id)
    const translationsMatch = ASSET_MANIFEST_LOCALES.every(
      (locale) => existingTranslations?.get(locale) === entry.name[locale],
    )
    const unchanged =
      existing.projectTypeId === values.projectTypeId &&
      existing.category === values.category &&
      existing.kind === values.kind &&
      existing.materialId === values.materialId &&
      existing.familyKey === values.familyKey &&
      sameJson(existing.variantParams, values.variantParams) &&
      existing.sortOrder === values.sortOrder &&
      existing.source === values.source &&
      existing.isSystem &&
      existing.reviewStatus === 'approved' &&
      sameTags(existing.tags, values.tags) &&
      sameJson(existing.geometry, values.geometry) &&
      sameJson(existing.bbox, values.bbox) &&
      sameJson(existing.anchors, values.anchors) &&
      sameJson(existing.metrics, values.metrics) &&
      existing.triangleCount === values.triangleCount &&
      translationsMatch

    return {
      key: entry.key,
      action: unchanged ? 'unchanged' : 'update',
      id: existing.id,
      entry,
      values,
      errors,
    }
  })

  const summary = {
    total: plans.length,
    create: plans.filter((plan) => plan.action === 'create').length,
    update: plans.filter((plan) => plan.action === 'update').length,
    unchanged: plans.filter((plan) => plan.action === 'unchanged').length,
    error: plans.filter((plan) => plan.action === 'error').length,
  }

  if (!apply || summary.error > 0) {
    return {
      dryRun: !apply,
      applied: false,
      summary,
      results: plans.map((plan) => ({
        key: plan.key,
        action: plan.action,
        ...(plan.id ? { id: plan.id } : {}),
        ...(plan.errors.length > 0 ? { errors: plan.errors } : {}),
      })),
    }
  }

  const now = new Date()
  const ids = await db.transaction(async (tx) => {
    const appliedIds: string[] = []
    for (const plan of plans) {
      if (!plan.values || !plan.entry) {
        appliedIds.push(plan.id ?? '')
        continue
      }
      const { values } = plan
      const translationValues = ASSET_MANIFEST_LOCALES.map((locale) => ({
        locale,
        name: plan.entry!.name[locale],
      }))

      if (plan.action === 'create') {
        const [row] = await tx
          .insert(assetPresets)
          .values({
            key: plan.key,
            projectTypeId: values.projectTypeId,
            category: values.category,
            kind: values.kind,
            geometry: values.geometry,
            materialId: values.materialId,
            familyKey: values.familyKey,
            variantParams: values.variantParams,
            tags: values.tags,
            isSystem: true,
            isActive: true,
            sortOrder: values.sortOrder,
            source: values.source,
            reviewStatus: 'approved',
            reviewNote: null,
            bbox: values.bbox,
            anchors: values.anchors,
            metrics: values.metrics,
            triangleCount: values.triangleCount,
          })
          .returning({ id: assetPresets.id })

        if (!row) throw new Error(`新增素材 ${plan.key} 失败`)
        plan.id = row.id
        appliedIds.push(row.id)
        await tx.insert(assetPresetTranslations).values(
          translationValues.map((item) => ({
            assetPresetId: row.id,
            locale: item.locale,
            name: item.name,
          })),
        )
        continue
      }

      const id = plan.id
      if (!id) throw new Error(`素材 ${plan.key} 缺少 id`)
      appliedIds.push(id)

      if (plan.action === 'unchanged') continue

      await tx
        .update(assetPresets)
        .set({
          projectTypeId: values.projectTypeId,
          category: values.category,
          kind: values.kind,
          geometry: values.geometry,
          materialId: values.materialId,
          familyKey: values.familyKey,
          variantParams: values.variantParams,
          tags: values.tags,
          sortOrder: values.sortOrder,
          source: values.source,
          isSystem: true,
          reviewStatus: 'approved',
          reviewNote: null,
          bbox: values.bbox,
          anchors: values.anchors,
          metrics: values.metrics,
          triangleCount: values.triangleCount,
          updatedAt: now,
        })
        .where(eq(assetPresets.id, id))

      await tx
        .insert(assetPresetTranslations)
        .values(
          translationValues.map((item) => ({
            assetPresetId: id,
            locale: item.locale,
            name: item.name,
          })),
        )
        .onConflictDoUpdate({
          target: [assetPresetTranslations.assetPresetId, assetPresetTranslations.locale],
          set: { name: sql`excluded.name`, updatedAt: now },
        })
    }
    if (appliedIds.length !== plans.length || appliedIds.some((id) => !id)) {
      throw new Error('导入事务未返回完整素材 ID，已回滚')
    }
    return appliedIds
  })

  return {
    dryRun: false,
    applied: true,
    summary,
    results: plans.map((plan, index) => ({
      key: plan.key,
      action: plan.action,
      ...(ids[index] ? { id: ids[index] } : plan.id ? { id: plan.id } : {}),
    })),
  }
}
