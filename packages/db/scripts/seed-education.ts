/**
 * 教育教学内容 seed：本地清单默认 dry-run，`--apply` 才写库。
 *
 * 用法：
 *   pnpm --filter @snap3d/db seed:education               # 本地校验 + 计划输出
 *   pnpm --filter @snap3d/db seed:education -- --apply    # 事务写库（幂等）
 *
 * 写入范围（只涉及 education）：
 * - project_types 1 行 + project_type_translations 14 行
 * - scene_templates 5 行 + scene_template_translations 70 行（v3）
 * - materials 21 行 + material_translations
 * - asset_presets 15 行 + asset_preset_translations
 *
 * 不改动其它项目类型的类型/模板/素材/项目；不删除任何行。
 * 模板缩略图与项目类型封面使用仓库内静态资源路径（apps/web/public/content/education）。
 */
import { composeSceneV3, DEFAULT_SCENE_V3_PRESENTATION } from '@snap3d/scene'
import { DEFAULT_MATERIAL_PARAMS, computeAssetMetrics } from '@snap3d/shared'
import { and, count, eq, like, ne } from 'drizzle-orm'

import type { Database } from '../src/client'
import { createDatabase } from '../src/client'
import {
  EDUCATION_ASSET_SEEDS,
  EDUCATION_MATERIAL_SEEDS,
  EDUCATION_PROJECT_TYPE,
  EDUCATION_PROJECT_TYPE_DESCRIPTION,
  EDUCATION_PROJECT_TYPE_NAME,
  EDUCATION_TEMPLATE_SEEDS,
  assertEducationLocalized,
} from '../src/education-content'
import {
  createEducationSeedTemplateScene,
  EDUCATION_TEMPLATE_LIMITS,
} from '../src/education-template-scene'
import { B3_LOCALES, type Localized } from '../src/b3-shared'
import { readDatabaseUrl } from '../src/env'
import {
  assetPresetTranslations,
  assetPresets,
  languages,
  materialTranslations,
  materials,
  projectTypeTranslations,
  projectTypes,
  sceneTemplateTranslations,
  sceneTemplates,
} from '../src/schema'

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

const APPLY = process.argv.includes('--apply')

/** 按 locale 取值；缺失时回退简体中文，避免写入 undefined。 */
function pick(value: Localized, locale: string): string {
  return value[locale as keyof Localized] ?? value['zh-CN']
}

export interface EducationSeedCounts {
  projectTypes: number
  projectTypeTranslations: number
  templates: number
  templateTranslations: number
  materials: number
  materialTranslations: number
  assets: number
  assetTranslations: number
}

export interface EducationSeedResult {
  mode: 'dry-run' | 'apply'
  locales: string[]
  before: EducationSeedCounts
  after: EducationSeedCounts
}

/** 静态校验：14 语言齐全、五个模板都能 compose v3 且不超预算。 */
export function validateEducationContent(): void {
  assertEducationLocalized('project type name', EDUCATION_PROJECT_TYPE_NAME)
  assertEducationLocalized('project type description', EDUCATION_PROJECT_TYPE_DESCRIPTION)
  for (const template of EDUCATION_TEMPLATE_SEEDS) {
    assertEducationLocalized(`template ${template.key} name`, template.name)
    assertEducationLocalized(`template ${template.key} description`, template.description)
  }
  for (const asset of EDUCATION_ASSET_SEEDS) {
    assertEducationLocalized(`asset ${asset.key} name`, asset.name)
  }
  for (const material of EDUCATION_MATERIAL_SEEDS) {
    assertEducationLocalized(`material ${material.key} name`, material.name)
  }

  for (const template of EDUCATION_TEMPLATE_SEEDS) {
    const scene = createEducationSeedTemplateScene(template.kind)
    const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION, EDUCATION_TEMPLATE_LIMITS)
    if (composed.success === false) {
      throw new Error(
        `模板 ${template.key} 未通过 v3 校验：${composed.issues[0]?.message ?? 'unknown'}`,
      )
    }
  }
}

async function readCounts(tx: Transaction): Promise<EducationSeedCounts> {
  const [typeRow] = await tx
    .select({ id: projectTypes.id })
    .from(projectTypes)
    .where(eq(projectTypes.code, EDUCATION_PROJECT_TYPE.code))
    .limit(1)

  const typeId = typeRow?.id ?? null

  const [templateCount] = await tx
    .select({ value: count() })
    .from(sceneTemplates)
    .where(
      typeId ? eq(sceneTemplates.projectTypeId, typeId) : like(sceneTemplates.key, 'education.%'),
    )
  const [assetCount] = await tx
    .select({ value: count() })
    .from(assetPresets)
    .where(typeId ? eq(assetPresets.projectTypeId, typeId) : like(assetPresets.key, 'education.%'))
  const [materialCount] = await tx
    .select({ value: count() })
    .from(materials)
    .where(like(materials.key, 'edu.%'))

  return {
    projectTypes: typeId ? 1 : 0,
    projectTypeTranslations: typeId
      ? ((
          await tx
            .select({ value: count() })
            .from(projectTypeTranslations)
            .where(eq(projectTypeTranslations.projectTypeId, typeId))
        )[0]?.value ?? 0)
      : 0,
    templates: templateCount?.value ?? 0,
    // 模板翻译先按模板 id 批量统计；typeId 缺失时为 0。
    templateTranslations: typeId
      ? ((
          await tx
            .select({ value: count() })
            .from(sceneTemplateTranslations)
            .innerJoin(sceneTemplates, eq(sceneTemplateTranslations.templateId, sceneTemplates.id))
            .where(eq(sceneTemplates.projectTypeId, typeId))
        )[0]?.value ?? 0)
      : 0,
    materials: materialCount?.value ?? 0,
    materialTranslations: materialCount?.value
      ? ((
          await tx
            .select({ value: count() })
            .from(materialTranslations)
            .innerJoin(materials, eq(materialTranslations.materialId, materials.id))
            .where(like(materials.key, 'edu.%'))
        )[0]?.value ?? 0)
      : 0,
    assets: assetCount?.value ?? 0,
    assetTranslations: assetCount?.value
      ? ((
          await tx
            .select({ value: count() })
            .from(assetPresetTranslations)
            .innerJoin(assetPresets, eq(assetPresetTranslations.assetPresetId, assetPresets.id))
            .where(like(assetPresets.key, 'education.%'))
        )[0]?.value ?? 0)
      : 0,
  }
}

async function availableLocales(tx: Transaction): Promise<string[]> {
  const rows = await tx.select({ code: languages.code }).from(languages)
  const installed = new Set(rows.map((row) => row.code))
  return B3_LOCALES.filter((locale) => installed.has(locale))
}

async function upsertProjectType(tx: Transaction): Promise<string> {
  const seed = EDUCATION_PROJECT_TYPE
  const [row] = await tx
    .insert(projectTypes)
    .values({
      code: seed.code,
      unit: seed.unit,
      displayUnit: seed.displayUnit,
      gridSize: String(seed.gridSize),
      config: seed.config,
      defaultScene: seed.defaultScene,
      coverUrl: seed.coverUrl,
      isActive: true,
      sortOrder: seed.sortOrder,
    })
    .onConflictDoUpdate({
      target: projectTypes.code,
      set: {
        unit: seed.unit,
        displayUnit: seed.displayUnit,
        gridSize: String(seed.gridSize),
        config: seed.config,
        defaultScene: seed.defaultScene,
        coverUrl: seed.coverUrl,
        isActive: true,
        sortOrder: seed.sortOrder,
        updatedAt: new Date(),
      },
    })
    .returning({ id: projectTypes.id })

  if (!row) throw new Error('写入 education 项目类型失败')
  return row.id
}

async function upsertMaterials(
  tx: Transaction,
  typeId: string,
  locales: string[],
): Promise<Map<string, { id: string; params: typeof DEFAULT_MATERIAL_PARAMS }>> {
  const result = new Map<string, { id: string; params: typeof DEFAULT_MATERIAL_PARAMS }>()
  for (const seed of EDUCATION_MATERIAL_SEEDS) {
    const params = { ...DEFAULT_MATERIAL_PARAMS, ...seed.params }
    const [row] = await tx
      .insert(materials)
      .values({
        key: seed.key,
        ownerId: null,
        projectTypeId: typeId,
        params,
        isSystem: true,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: materials.key,
        set: {
          projectTypeId: typeId,
          params,
          isSystem: true,
          isActive: true,
          updatedAt: new Date(),
        },
      })
      .returning({ id: materials.id })
    if (!row) throw new Error(`写入教育材质失败：${seed.key}`)
    result.set(seed.key, { id: row.id, params })

    for (const locale of locales) {
      await tx
        .insert(materialTranslations)
        .values({ materialId: row.id, locale, name: pick(seed.name, locale) })
        .onConflictDoUpdate({
          target: [materialTranslations.materialId, materialTranslations.locale],
          set: { name: pick(seed.name, locale), updatedAt: new Date() },
        })
    }
  }
  return result
}

async function upsertAssets(
  tx: Transaction,
  typeId: string,
  locales: string[],
  materialById: Map<string, { id: string; params: typeof DEFAULT_MATERIAL_PARAMS }>,
): Promise<void> {
  for (const seed of EDUCATION_ASSET_SEEDS) {
    const material = materialById.get(seed.materialKey)
    if (!material) throw new Error(`素材 ${seed.key} 的材质 ${seed.materialKey} 不存在`)
    const meta = computeAssetMetrics(seed.geometry, material.params)
    const values = {
      key: seed.key,
      projectTypeId: typeId,
      category: seed.category,
      kind: seed.geometry.kind,
      geometry: seed.geometry as unknown as Record<string, unknown>,
      materialId: material.id,
      triangleCount: meta.metrics.triangles,
      familyKey: seed.familyKey,
      variantParams: seed.variantParams,
      tags: seed.tags,
      isSystem: true,
      isActive: true,
      sortOrder: seed.sortOrder,
      source: 'system' as const,
      reviewStatus: 'approved' as const,
      bbox: meta.bbox,
      anchors: meta.anchors,
      metrics: meta.metrics,
      thumbnailUrl: `/content/education/asset-${seed.key.split('.').pop()}.png`,
    }

    const [row] = await tx
      .insert(assetPresets)
      .values(values)
      .onConflictDoUpdate({
        target: assetPresets.key,
        set: { ...values, updatedAt: new Date() },
      })
      .returning({ id: assetPresets.id })
    if (!row) throw new Error(`写入教育素材失败：${seed.key}`)

    for (const locale of locales) {
      await tx
        .insert(assetPresetTranslations)
        .values({
          assetPresetId: row.id,
          locale,
          name: pick(seed.name, locale),
          description: null,
        })
        .onConflictDoUpdate({
          target: [assetPresetTranslations.assetPresetId, assetPresetTranslations.locale],
          set: { name: pick(seed.name, locale), updatedAt: new Date() },
        })
    }
  }
}

async function upsertTemplates(tx: Transaction, typeId: string, locales: string[]): Promise<void> {
  // 只在本类型内清理旧的默认标记，保证 is_default 每类型唯一。
  await tx
    .update(sceneTemplates)
    .set({ isDefault: false, updatedAt: new Date() })
    .where(
      and(
        eq(sceneTemplates.projectTypeId, typeId),
        eq(sceneTemplates.isDefault, true),
        ne(sceneTemplates.key, 'education.earth'),
      ),
    )

  for (const seed of EDUCATION_TEMPLATE_SEEDS) {
    const scene = createEducationSeedTemplateScene(seed.kind)
    const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION, EDUCATION_TEMPLATE_LIMITS)
    if (composed.success === false) {
      throw new Error(
        `模板 ${seed.key} 未通过 v3 校验：${composed.issues[0]?.message ?? 'unknown'}`,
      )
    }

    const values = {
      key: seed.key,
      projectTypeId: typeId,
      scene: composed.data as unknown as Record<string, unknown>,
      schemaVersion: 3,
      thumbnailUrl: seed.thumbnailUrl,
      isDefault: seed.isDefault,
      isActive: true,
      sortOrder: seed.sortOrder,
    }

    const [row] = await tx
      .insert(sceneTemplates)
      .values(values)
      .onConflictDoUpdate({
        target: sceneTemplates.key,
        set: { ...values, updatedAt: new Date() },
      })
      .returning({ id: sceneTemplates.id })
    if (!row) throw new Error(`写入教育模板失败：${seed.key}`)

    for (const locale of locales) {
      await tx
        .insert(sceneTemplateTranslations)
        .values({
          templateId: row.id,
          locale,
          name: pick(seed.name, locale),
          description: pick(seed.description, locale),
        })
        .onConflictDoUpdate({
          target: [sceneTemplateTranslations.templateId, sceneTemplateTranslations.locale],
          set: {
            name: pick(seed.name, locale),
            description: pick(seed.description, locale),
            updatedAt: new Date(),
          },
        })
    }
  }
}

async function upsertProjectTypeTranslations(
  tx: Transaction,
  typeId: string,
  locales: string[],
): Promise<void> {
  for (const locale of locales) {
    await tx
      .insert(projectTypeTranslations)
      .values({
        projectTypeId: typeId,
        locale,
        name: pick(EDUCATION_PROJECT_TYPE_NAME, locale),
        description: pick(EDUCATION_PROJECT_TYPE_DESCRIPTION, locale),
      })
      .onConflictDoUpdate({
        target: [projectTypeTranslations.projectTypeId, projectTypeTranslations.locale],
        set: {
          name: pick(EDUCATION_PROJECT_TYPE_NAME, locale),
          description: pick(EDUCATION_PROJECT_TYPE_DESCRIPTION, locale),
          updatedAt: new Date(),
        },
      })
  }
}

/** 事务写入；失败整体回滚。返回写前/写后计数用于核对。 */
export async function seedEducationContent(
  db: Database,
  options: { apply: boolean } = { apply: APPLY },
): Promise<EducationSeedResult> {
  validateEducationContent()

  if (!options.apply) {
    const locales = B3_LOCALES.length
    return {
      mode: 'dry-run',
      locales: [...B3_LOCALES],
      before: {
        projectTypes: 0,
        projectTypeTranslations: 0,
        templates: 0,
        templateTranslations: 0,
        materials: 0,
        materialTranslations: 0,
        assets: 0,
        assetTranslations: 0,
      },
      after: {
        projectTypes: 1,
        projectTypeTranslations: locales,
        templates: EDUCATION_TEMPLATE_SEEDS.length,
        templateTranslations: EDUCATION_TEMPLATE_SEEDS.length * locales,
        materials: EDUCATION_MATERIAL_SEEDS.length,
        materialTranslations: EDUCATION_MATERIAL_SEEDS.length * locales,
        assets: EDUCATION_ASSET_SEEDS.length,
        assetTranslations: EDUCATION_ASSET_SEEDS.length * locales,
      },
    }
  }

  return db.transaction(async (tx) => {
    const before = await readCounts(tx)
    const locales = await availableLocales(tx)
    if (locales.length < B3_LOCALES.length) {
      const missing = B3_LOCALES.filter((locale) => !locales.includes(locale))
      console.warn(`[seed-education] languages 表缺少语言，将跳过：${missing.join(', ')}`)
    }

    const typeId = await upsertProjectType(tx)
    await upsertProjectTypeTranslations(tx, typeId, locales)
    const materialById = await upsertMaterials(tx, typeId, locales)
    await upsertAssets(tx, typeId, locales, materialById)
    await upsertTemplates(tx, typeId, locales)

    const after = await readCounts(tx)
    return { mode: 'apply' as const, locales, before, after }
  })
}

async function main() {
  const { db, pool } = createDatabase(readDatabaseUrl())
  try {
    const result = await seedEducationContent(db, { apply: APPLY })
    console.log(
      `[seed-education] mode=${result.mode} locales=${result.locales.length} ` +
        `before=${JSON.stringify(result.before)} after=${JSON.stringify(result.after)}`,
    )
    if (!APPLY) console.log('[seed-education] dry-run 完成，未写库。确认后加 --apply。')
  } finally {
    await pool.end()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
