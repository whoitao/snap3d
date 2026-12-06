/**
 * B3 内容准备（C3.1–C3.8）：本地清单默认 dry-run，`--apply` 才写库。
 *
 * 用法：
 *   pnpm --filter @snap3d/db seed:b3                 # 只做本地校验和计划输出
 *   pnpm --filter @snap3d/db seed:b3 -- --apply      # 确认后写库（幂等）
 *
 * 写入内容：
 * - 工业 48（传动/轴承/型材/夹具）+ 家电 28 + 空间 27 + 通用 6，共 109 个新素材
 * - 家电类型 config 增加 controls 分类；空间类型 config 增加 lighting/appliance/outdoor
 * - 11 套模板场景刷新（B1 三套 + 工业三套 + 新增 5 套）
 * - B2 的 2 个工业占位行置为 isActive=false
 *
 * 缩略图仍由后台批量生成流程补，脚本不写 thumbnailUrl。
 */
import { DEFAULT_MATERIAL_PARAMS, computeAssetMetrics } from '@snap3d/shared'
import { composeSceneV3, DEFAULT_SCENE_V3_PRESENTATION } from '@snap3d/scene'
import { eq, inArray } from 'drizzle-orm'

import type { Database } from '../src/client'
import { createDatabase } from '../src/client'
import { readDatabaseUrl } from '../src/env'
import { B3_APPLIANCE_ASSETS } from '../src/b3-appliance'
import { B3_GENERIC_ASSETS } from '../src/b3-generic'
import { B3_INDUSTRIAL_ASSETS, B3_INDUSTRIAL_PLACEHOLDER_KEYS } from '../src/b3-industrial'
import { B3_INTERIOR_ASSETS } from '../src/b3-interior'
import { B3_LOCALES, type B3AssetSeed, type Localized } from '../src/b3-shared'
import { createB3TemplateScene, B3_TEMPLATE_LIMITS } from '../src/b3-template-scene'
import { B3_TEMPLATE_SEEDS } from '../src/b3-templates'
import {
  assetPresetTranslations,
  assetPresets,
  materials,
  projectTypes,
  sceneTemplateTranslations,
  sceneTemplates,
} from '../src/schema'

const APPLY = process.argv.includes('--apply')

export const B3_ASSETS: B3AssetSeed[] = [
  ...B3_INDUSTRIAL_ASSETS,
  ...B3_APPLIANCE_ASSETS,
  ...B3_INTERIOR_ASSETS,
  ...B3_GENERIC_ASSETS,
]

const NEW_CATEGORIES: Record<'appliance' | 'interior', Array<{ key: string; name: Localized }>> = {
  appliance: [
    {
      key: 'controls',
      name: {
        'zh-CN': '控制',
        'zh-TW': '控制',
        'en-US': 'Controls',
        'ja-JP': 'コントロール',
        'ko-KR': '제어',
        'fr-FR': 'Commandes',
        'de-DE': 'Bedienung',
        'es-ES': 'Controles',
        'pt-BR': 'Controles',
        'ru-RU': 'Управление',
        'ar-SA': 'عناصر التحكم',
        'hi-IN': 'नियंत्रण',
        'id-ID': 'Kontrol',
        'vi-VN': 'Điều khiển',
      },
    },
  ],
  interior: [
    {
      key: 'lighting',
      name: {
        'zh-CN': '灯光',
        'zh-TW': '燈光',
        'en-US': 'Lighting',
        'ja-JP': '照明',
        'ko-KR': '조명',
        'fr-FR': 'Éclairage',
        'de-DE': 'Beleuchtung',
        'es-ES': 'Iluminación',
        'pt-BR': 'Iluminação',
        'ru-RU': 'Освещение',
        'ar-SA': 'إضاءة',
        'hi-IN': 'प्रकाश',
        'id-ID': 'Pencahayaan',
        'vi-VN': 'Chiếu sáng',
      },
    },
    {
      key: 'appliance',
      name: {
        'zh-CN': '家电',
        'zh-TW': '家電',
        'en-US': 'Appliances',
        'ja-JP': '家電',
        'ko-KR': '가전',
        'fr-FR': 'Électroménager',
        'de-DE': 'Haushaltsgeräte',
        'es-ES': 'Electrodomésticos',
        'pt-BR': 'Eletrodomésticos',
        'ru-RU': 'Бытовая техника',
        'ar-SA': 'أجهزة منزلية',
        'hi-IN': 'उपकरण',
        'id-ID': 'Peralatan rumah',
        'vi-VN': 'Thiết bị gia dụng',
      },
    },
    {
      key: 'outdoor',
      name: {
        'zh-CN': '户外',
        'zh-TW': '戶外',
        'en-US': 'Outdoor',
        'ja-JP': '屋外',
        'ko-KR': '야외',
        'fr-FR': 'Extérieur',
        'de-DE': 'Außenbereich',
        'es-ES': 'Exterior',
        'pt-BR': 'Área externa',
        'ru-RU': 'На улице',
        'ar-SA': 'خارجي',
        'hi-IN': 'आउटडोर',
        'id-ID': 'Luar ruangan',
        'vi-VN': 'Ngoài trời',
      },
    },
  ],
}

async function projectTypeId(db: Database, code: string): Promise<string> {
  const [row] = await db
    .select({ id: projectTypes.id })
    .from(projectTypes)
    .where(eq(projectTypes.code, code))
    .limit(1)
  if (!row) throw new Error(`project type ${code} not found`)
  return row.id
}

async function mergeCategories(db: Database, code: 'appliance' | 'interior'): Promise<void> {
  const [row] = await db
    .select({ id: projectTypes.id, config: projectTypes.config })
    .from(projectTypes)
    .where(eq(projectTypes.code, code))
    .limit(1)
  if (!row) throw new Error(`project type ${code} not found`)

  const config = row.config as Record<string, unknown>
  const existing = Array.isArray(config.assetCategories)
    ? (config.assetCategories as Array<Record<string, unknown>>)
    : []
  const existingKeys = new Set(existing.map((item) => String(item.key)))
  const added = NEW_CATEGORIES[code]
    .filter((item) => !existingKeys.has(item.key))
    .map((item) => ({ key: item.key, name: item.name['zh-CN'], translations: item.name }))

  if (added.length === 0) return
  if (!APPLY) return
  await db
    .update(projectTypes)
    .set({
      config: { ...config, assetCategories: [...existing, ...added] },
      updatedAt: new Date(),
    })
    .where(eq(projectTypes.id, row.id))
}

interface MaterialRow {
  id: string
  params: typeof DEFAULT_MATERIAL_PARAMS
}

async function loadMaterials(db: Database): Promise<Map<string, MaterialRow>> {
  const rows = await db
    .select({ id: materials.id, key: materials.key, params: materials.params })
    .from(materials)
  return new Map(
    rows
      .filter((row): row is typeof row & { key: string } => Boolean(row.key))
      .map((row) => [
        row.key,
        {
          id: row.id,
          params: {
            ...DEFAULT_MATERIAL_PARAMS,
            ...(row.params as Record<string, unknown>),
          } as MaterialRow['params'],
        },
      ]),
  )
}

async function writeAsset(
  db: Database,
  entry: B3AssetSeed,
  typeIds: Record<B3AssetSeed['projectType'], string>,
  materialById: Map<string, MaterialRow>,
): Promise<void> {
  const material = materialById.get(entry.materialKey)
  if (!material) throw new Error(`asset material ${entry.materialKey} not found (${entry.key})`)
  const meta = computeAssetMetrics(entry.geometry, material.params)

  const values = {
    key: entry.key,
    projectTypeId: typeIds[entry.projectType],
    category: entry.category,
    kind: entry.geometry.kind,
    geometry: entry.geometry as unknown as Record<string, unknown>,
    materialId: material.id,
    triangleCount: meta.metrics.triangles,
    familyKey: entry.familyKey,
    variantParams: entry.variantParams,
    tags: entry.tags,
    isSystem: true,
    isActive: true,
    sortOrder: entry.sortOrder,
    source: 'system' as const,
    reviewStatus: 'approved' as const,
    bbox: meta.bbox,
    anchors: meta.anchors,
    metrics: meta.metrics,
  }

  const [inserted] = await db
    .insert(assetPresets)
    .values(values)
    .onConflictDoNothing({ target: assetPresets.key })
    .returning({ id: assetPresets.id })

  let id = inserted?.id
  if (!id) {
    const [existing] = await db
      .select({ id: assetPresets.id })
      .from(assetPresets)
      .where(eq(assetPresets.key, entry.key))
      .limit(1)
    if (!existing) throw new Error(`asset ${entry.key} not found after insert`)
    id = existing.id
  }

  await db.update(assetPresets).set(values).where(eq(assetPresets.id, id))

  for (const locale of B3_LOCALES) {
    await db
      .insert(assetPresetTranslations)
      .values({
        assetPresetId: id,
        locale,
        name: entry.name[locale],
        description: null,
      })
      .onConflictDoUpdate({
        target: [assetPresetTranslations.assetPresetId, assetPresetTranslations.locale],
        set: { name: entry.name[locale] },
      })
  }
}

async function deactivatePlaceholders(db: Database): Promise<void> {
  if (!APPLY) return
  await db
    .update(assetPresets)
    .set({ isActive: false })
    .where(inArray(assetPresets.key, [...B3_INDUSTRIAL_PLACEHOLDER_KEYS]))
}

async function writeTemplate(
  db: Database,
  seed: (typeof B3_TEMPLATE_SEEDS)[number],
  typeIds: Record<string, string>,
): Promise<void> {
  const scene = createB3TemplateScene(seed.kind)
  const limits = B3_TEMPLATE_LIMITS[seed.projectType]
  const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION, {
    maxNodes: limits.maxNodes,
    maxShadowLights: limits.maxShadowLights,
  })
  if (composed.success === false) {
    throw new Error(`template ${seed.key} invalid: ${composed.issues[0]?.message ?? 'unknown'}`)
  }

  const typeId = typeIds[seed.projectType]
  if (!typeId) throw new Error(`template ${seed.key}: project type ${seed.projectType} missing`)

  const values = {
    key: seed.key,
    projectTypeId: typeId,
    scene: composed.data as unknown as Record<string, unknown>,
    schemaVersion: 3,
    thumbnailUrl: null,
    isDefault: seed.isDefault,
    isActive: true,
    sortOrder: seed.sortOrder,
  }

  const [inserted] = await db
    .insert(sceneTemplates)
    .values(values)
    .onConflictDoNothing({ target: sceneTemplates.key })
    .returning({ id: sceneTemplates.id })

  let id = inserted?.id
  if (!id) {
    const [existing] = await db
      .select({ id: sceneTemplates.id })
      .from(sceneTemplates)
      .where(eq(sceneTemplates.key, seed.key))
      .limit(1)
    if (!existing) throw new Error(`template ${seed.key} not found after insert`)
    id = existing.id
  }

  await db.update(sceneTemplates).set(values).where(eq(sceneTemplates.id, id))

  for (const locale of B3_LOCALES) {
    await db
      .insert(sceneTemplateTranslations)
      .values({
        templateId: id,
        locale,
        name: seed.name[locale],
        description: null,
      })
      .onConflictDoUpdate({
        target: [sceneTemplateTranslations.templateId, sceneTemplateTranslations.locale],
        set: { name: seed.name[locale] },
      })
  }
}

export async function seedB3Content(db: Database): Promise<{
  assets: number
  templates: number
  categories: number
}> {
  const typeIds = {
    industrial: await projectTypeId(db, 'industrial'),
    appliance: await projectTypeId(db, 'appliance'),
    interior: await projectTypeId(db, 'interior'),
    generic: await projectTypeId(db, 'generic'),
  }
  const templateTypeIds = {
    ...typeIds,
    generic: await projectTypeId(db, 'generic'),
  }

  await mergeCategories(db, 'appliance')
  await mergeCategories(db, 'interior')

  const materialById = await loadMaterials(db)
  for (const entry of B3_ASSETS) {
    if (!APPLY) continue
    await writeAsset(db, entry, typeIds, materialById)
  }
  await deactivatePlaceholders(db)

  for (const seed of B3_TEMPLATE_SEEDS) {
    if (!APPLY) {
      const scene = createB3TemplateScene(seed.kind)
      const limits = B3_TEMPLATE_LIMITS[seed.projectType]
      const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION, {
        maxNodes: limits.maxNodes,
        maxShadowLights: limits.maxShadowLights,
      })
      if (composed.success === false) {
        throw new Error(`template ${seed.key} invalid: ${composed.issues[0]?.message ?? 'unknown'}`)
      }
      continue
    }
    await writeTemplate(db, seed, templateTypeIds)
  }

  return {
    assets: B3_ASSETS.length,
    templates: B3_TEMPLATE_SEEDS.length,
    categories: NEW_CATEGORIES.appliance.length + NEW_CATEGORIES.interior.length,
  }
}

async function main() {
  const { db, pool } = createDatabase(readDatabaseUrl())
  try {
    const summary = await seedB3Content(db)
    console.log(
      `[seed-b3] mode=${APPLY ? 'apply' : 'dry-run'} assets=${summary.assets} templates=${summary.templates} newCategories=${summary.categories}`,
    )
    if (!APPLY) console.log('[seed-b3] dry-run 完成，未写库。确认后加 --apply。')
  } finally {
    await pool.end()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
