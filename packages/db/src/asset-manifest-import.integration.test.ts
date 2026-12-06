import {
  ASSET_MANIFEST_LOCALES,
  DEFAULT_MATERIAL_PARAMS,
  type AssetManifestEntry,
} from '@snap3d/shared'
import { eq, like } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { importAssetManifests } from './asset-manifest-import'
import { createDatabase, type Database } from './client'
import { assetPresetTranslations, assetPresets, languages, materials, projectTypes } from './schema'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const ASSET_KEY = 'c4test.asset.cube'
const PROJECT_TYPE_CODE = 'c4test'
const MATERIAL_KEY = 'c4test.material'

function buildManifest(name: string): AssetManifestEntry {
  return {
    schemaVersion: 1,
    key: ASSET_KEY,
    projectType: PROJECT_TYPE_CODE,
    room: 'living',
    category: 'furniture',
    sortOrder: 10,
    source: 'manual',
    isSystem: true,
    reviewStatus: 'approved',
    materialKey: MATERIAL_KEY,
    familyKey: null,
    variantParams: {},
    name: Object.fromEntries(ASSET_MANIFEST_LOCALES.map((locale) => [locale, name])),
    tags: Object.fromEntries(ASSET_MANIFEST_LOCALES.map((locale) => [locale, ['测试']])),
    geometry: {
      kind: 'primitive',
      shape: 'box',
      params: { width: 1, height: 1, depth: 1 },
    },
  }
}

async function cleanup(db: Database) {
  // 守卫禁止删除系统素材；测试数据先摘掉系统标记再清理。
  await db.update(assetPresets).set({ isSystem: false }).where(like(assetPresets.key, 'c4test.%'))
  await db.delete(assetPresets).where(like(assetPresets.key, 'c4test.%'))
  await db.update(materials).set({ isSystem: false }).where(like(materials.key, 'c4test.%'))
  await db.delete(materials).where(like(materials.key, 'c4test.%'))
  await db.delete(projectTypes).where(like(projectTypes.code, 'c4test%'))
}

const describeWithDatabase = TEST_DATABASE_URL ? describe : describe.skip

describeWithDatabase('C4 manifest 导入 apply 集成测试', () => {
  let connection: ReturnType<typeof createDatabase>
  let db: Database

  beforeAll(async () => {
    connection = createDatabase(TEST_DATABASE_URL!)
    db = connection.db

    await cleanup(db)

    await db
      .insert(languages)
      .values(
        ASSET_MANIFEST_LOCALES.map((code, index) => ({
          code,
          nativeName: code,
          direction: code === 'ar-SA' ? 'rtl' : 'ltr',
          isDefault: code === 'zh-CN',
          sortOrder: index + 1,
        })),
      )
      .onConflictDoNothing()

    await db.insert(projectTypes).values({
      code: PROJECT_TYPE_CODE,
      unit: 'm',
      displayUnit: 'm',
      gridSize: '0.05',
      config: {
        assetCategories: [{ key: 'furniture', name: '家具' }],
        materialKeys: [MATERIAL_KEY],
        environmentKeys: [],
      },
      defaultScene: { schemaVersion: 1, nodes: [] },
    })

    await db.insert(materials).values({
      key: MATERIAL_KEY,
      params: DEFAULT_MATERIAL_PARAMS,
      isSystem: true,
      isActive: true,
    })
  })

  afterAll(async () => {
    if (!db) return
    await cleanup(db)
    await connection.pool.end()
  })

  it('首次 apply 实际插入素材与 14 条翻译，第二次 apply 全部 unchanged', async () => {
    const first = await importAssetManifests(db, [buildManifest('集成测试方块')], true)

    expect(first.applied).toBe(true)
    expect(first.summary).toMatchObject({ total: 1, create: 1, update: 0, unchanged: 0, error: 0 })
    expect(first.results[0]?.id).toBeTruthy()

    const rows = await db
      .select({
        id: assetPresets.id,
        key: assetPresets.key,
        source: assetPresets.source,
        isSystem: assetPresets.isSystem,
        reviewStatus: assetPresets.reviewStatus,
      })
      .from(assetPresets)
      .where(like(assetPresets.key, 'c4test.%'))

    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      key: ASSET_KEY,
      source: 'manual',
      isSystem: true,
      reviewStatus: 'approved',
    })

    const translations = await db
      .select({ locale: assetPresetTranslations.locale })
      .from(assetPresetTranslations)
      .where(eq(assetPresetTranslations.assetPresetId, rows[0]!.id))

    expect(translations).toHaveLength(ASSET_MANIFEST_LOCALES.length)
    expect(new Set(translations.map((item) => item.locale))).toEqual(
      new Set(ASSET_MANIFEST_LOCALES),
    )

    const second = await importAssetManifests(db, [buildManifest('集成测试方块')], true)
    expect(second.applied).toBe(true)
    expect(second.summary).toMatchObject({ total: 1, create: 0, update: 0, unchanged: 1, error: 0 })

    const afterSecond = await db
      .select({ id: assetPresets.id })
      .from(assetPresets)
      .where(like(assetPresets.key, 'c4test.%'))
    expect(afterSecond).toHaveLength(1)
  })
})
