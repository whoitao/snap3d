import { createTemplateScene } from '@snap3d/scene'
import { eq } from 'drizzle-orm'

import type { Database } from '../src/client'
import { createDatabase } from '../src/client'
import { readDatabaseUrl } from '../src/env'
import { PROJECT_TYPE_SEEDS } from '../src/seed-content'
import { SEED_LANGUAGES } from '../src/seed'
import {
  languages,
  projectTypeTranslations,
  projectTypes,
  sceneTemplateTranslations,
  sceneTemplates,
} from '../src/schema'

/**
 * C1.9 B1 内容准备：只写指定 key 的增量数据，可重复执行。
 *
 * - industrial 项目类型（mm / grid 5 / unitScale 0.001 / 5 分类 × 14 语言）
 * - 3 套旧代码模板入 scene_templates（generic / appliance / interior）
 *
 * 不重跑全量 seed，不覆盖已有类型配置或模板；封面由后台手动上传后回填。
 */

const LOCALES = [
  'zh-CN',
  'zh-TW',
  'en-US',
  'ja-JP',
  'ko-KR',
  'fr-FR',
  'de-DE',
  'es-ES',
  'pt-BR',
  'ru-RU',
  'ar-SA',
  'hi-IN',
  'id-ID',
  'vi-VN',
] as const

type Localized = Record<(typeof LOCALES)[number], string>

const INDUSTRIAL_TYPE: { name: Localized; description: Localized } = {
  name: {
    'zh-CN': '工业零件',
    'zh-TW': '工業零件',
    'en-US': 'Industrial Parts',
    'ja-JP': '工業部品',
    'ko-KR': '산업 부품',
    'fr-FR': 'Pièces industrielles',
    'de-DE': 'Industrieteile',
    'es-ES': 'Piezas industriales',
    'pt-BR': 'Peças industriais',
    'ru-RU': 'Промышленные детали',
    'ar-SA': 'قطع صناعية',
    'hi-IN': 'औद्योगिक पुर्जे',
    'id-ID': 'Suku cadang industri',
    'vi-VN': 'Linh kiện công nghiệp',
  },
  description: {
    'zh-CN': '以毫米建模的紧固件、齿轮、轴承与型材装配场景。',
    'zh-TW': '以毫米建模的緊固件、齒輪、軸承與型材裝配場景。',
    'en-US': 'Millimetre-scale fasteners, gears, bearings and profile assemblies.',
    'ja-JP': 'ミリ単位でモデリングする締結部品・歯車・軸受・形材の組立シーン。',
    'ko-KR': '밀리미터 단위로 모델링하는 체결구, 기어, 베어링, 프로파일 조립 장면.',
    'fr-FR': 'Fixations, engrenages, roulements et profilés modélisés au millimètre.',
    'de-DE': 'Verbindungselemente, Zahnräder, Lager und Profile im Millimeter-Maßstab.',
    'es-ES': 'Sujeciones, engranajes, rodamientos y perfiles modelados en milímetros.',
    'pt-BR': 'Fixadores, engrenagens, rolamentos e perfis modelados em milímetros.',
    'ru-RU': 'Крепёж, шестерни, подшипники и профили в миллиметровом масштабе.',
    'ar-SA': 'مثبتات وتروس ومحامل ومقاطع بمقياس المليمتر.',
    'hi-IN': 'मिलीमीटर पैमाने पर फास्टनर, गियर, बेयरिंग और प्रोफ़ाइल असेंबली।',
    'id-ID': 'Pengencang, roda gigi, bantalan, dan profil berskala milimeter.',
    'vi-VN': 'Ốc vít, bánh răng, vòng bi và định hình theo tỉ lệ milimét.',
  },
}

const CATEGORY_NAMES: Record<string, Localized> = {
  fasteners: {
    'zh-CN': '紧固件',
    'zh-TW': '緊固件',
    'en-US': 'Fasteners',
    'ja-JP': '締結部品',
    'ko-KR': '체결구',
    'fr-FR': 'Fixations',
    'de-DE': 'Verbindungselemente',
    'es-ES': 'Sujeciones',
    'pt-BR': 'Fixadores',
    'ru-RU': 'Крепёж',
    'ar-SA': 'مثبتات',
    'hi-IN': 'फास्टनर',
    'id-ID': 'Pengencang',
    'vi-VN': 'Ốc vít',
  },
  gears: {
    'zh-CN': '齿轮',
    'zh-TW': '齒輪',
    'en-US': 'Gears',
    'ja-JP': '歯車',
    'ko-KR': '기어',
    'fr-FR': 'Engrenages',
    'de-DE': 'Zahnräder',
    'es-ES': 'Engranajes',
    'pt-BR': 'Engrenagens',
    'ru-RU': 'Шестерни',
    'ar-SA': 'تروس',
    'hi-IN': 'गियर',
    'id-ID': 'Roda gigi',
    'vi-VN': 'Bánh răng',
  },
  bearings: {
    'zh-CN': '轴承',
    'zh-TW': '軸承',
    'en-US': 'Bearings',
    'ja-JP': 'ベアリング',
    'ko-KR': '베어링',
    'fr-FR': 'Roulements',
    'de-DE': 'Lager',
    'es-ES': 'Rodamientos',
    'pt-BR': 'Rolamentos',
    'ru-RU': 'Подшипники',
    'ar-SA': 'محامل',
    'hi-IN': 'बेयरिंग',
    'id-ID': 'Bantalan',
    'vi-VN': 'Vòng bi',
  },
  profiles: {
    'zh-CN': '型材',
    'zh-TW': '型材',
    'en-US': 'Profiles',
    'ja-JP': '形材',
    'ko-KR': '프로파일',
    'fr-FR': 'Profilés',
    'de-DE': 'Profile',
    'es-ES': 'Perfiles',
    'pt-BR': 'Perfis',
    'ru-RU': 'Профили',
    'ar-SA': 'مقاطع',
    'hi-IN': 'प्रोफ़ाइल',
    'id-ID': 'Profil',
    'vi-VN': 'Định hình',
  },
  assemblies: {
    'zh-CN': '装配',
    'zh-TW': '裝配',
    'en-US': 'Assemblies',
    'ja-JP': 'アセンブリ',
    'ko-KR': '어셈블리',
    'fr-FR': 'Ensembles',
    'de-DE': 'Baugruppen',
    'es-ES': 'Conjuntos',
    'pt-BR': 'Montagens',
    'ru-RU': 'Сборки',
    'ar-SA': 'تجميعات',
    'hi-IN': 'असेंबली',
    'id-ID': 'Rakitan',
    'vi-VN': 'Cụm lắp',
  },
}

const INDUSTRIAL_MATERIAL_KEYS = [
  'metal.brushed',
  'metal.polished',
  'plastic.white',
  'plastic.black',
  'glass.clear',
  'wood.walnut',
  'stone.concrete',
  'ceramic.white',
  'rubber.black',
  'emissive.cool',
  'fabric.gray',
  'stone.marble',
]

const INDUSTRIAL_ENVIRONMENT_KEYS = ['studio.soft', 'studio.highKey', 'studio.dark']

const TEMPLATE_SEEDS: Array<{
  key: string
  typeCode: 'generic' | 'appliance' | 'interior'
  name: Localized
}> = [
  {
    key: 'starter.generic',
    typeCode: 'generic',
    name: {
      'zh-CN': '通用展台',
      'zh-TW': '通用展台',
      'en-US': 'Generic Showcase',
      'ja-JP': '汎用ショーケース',
      'ko-KR': '범용 쇼케이스',
      'fr-FR': 'Présentoir générique',
      'de-DE': 'Allzweck-Showcase',
      'es-ES': 'Vitrina genérica',
      'pt-BR': 'Vitrine genérica',
      'ru-RU': 'Универсальная витрина',
      'ar-SA': 'منصة عرض عامة',
      'hi-IN': 'सामान्य शोकेस',
      'id-ID': 'Etalase umum',
      'vi-VN': 'Bục trưng bày chung',
    },
  },
  {
    key: 'starter.appliance',
    typeCode: 'appliance',
    name: {
      'zh-CN': '家电展台',
      'zh-TW': '家電展台',
      'en-US': 'Appliance Showcase',
      'ja-JP': '家電ショーケース',
      'ko-KR': '가전 쇼케이스',
      'fr-FR': 'Présentoir électroménager',
      'de-DE': 'Geräte-Showcase',
      'es-ES': 'Vitrina de electrodomésticos',
      'pt-BR': 'Vitrine de eletrodomésticos',
      'ru-RU': 'Витрина техники',
      'ar-SA': 'منصة أجهزة',
      'hi-IN': 'उपकरण शोकेस',
      'id-ID': 'Etalase peralatan',
      'vi-VN': 'Bục thiết bị',
    },
  },
  {
    key: 'starter.interior',
    typeCode: 'interior',
    name: {
      'zh-CN': '空间展台',
      'zh-TW': '空間展台',
      'en-US': 'Interior Showcase',
      'ja-JP': '空間ショーケース',
      'ko-KR': '인테리어 쇼케이스',
      'fr-FR': "Présentoir d'intérieur",
      'de-DE': 'Interieur-Showcase',
      'es-ES': 'Vitrina de interior',
      'pt-BR': 'Vitrine de interiores',
      'ru-RU': 'Витрина интерьера',
      'ar-SA': 'منصة داخلية',
      'hi-IN': 'इंटीरियर शोकेस',
      'id-ID': 'Etalase interior',
      'vi-VN': 'Bục nội thất',
    },
  },
]

async function ensureIndustrialType(db: Database): Promise<string> {
  const config = {
    assetCategories: Object.entries(CATEGORY_NAMES).map(([key, names]) => ({
      key,
      name: names['zh-CN'],
      translations: names,
    })),
    materialKeys: INDUSTRIAL_MATERIAL_KEYS,
    environmentKeys: INDUSTRIAL_ENVIRONMENT_KEYS,
    defaultCamera: { position: [0.12, 0.08, 0.16], target: [0, 0.03, 0], fov: 35 },
    exportDefaults: { format: 'glb', includeLights: true, includeCameras: true, unitScale: 0.001 },
    sceneLimits: { maxNodes: 500, maxTriangles: 300000, maxShadowLights: 8 },
  }

  const [inserted] = await db
    .insert(projectTypes)
    .values({
      code: 'industrial',
      unit: 'mm',
      displayUnit: 'mm',
      gridSize: '5',
      config,
      defaultScene: { schemaVersion: 1, nodes: [] },
      isActive: true,
      sortOrder: 4,
    })
    .onConflictDoNothing({ target: projectTypes.code })
    .returning({ id: projectTypes.id })

  let id = inserted?.id
  if (!id) {
    const [existing] = await db
      .select({ id: projectTypes.id })
      .from(projectTypes)
      .where(eq(projectTypes.code, 'industrial'))
      .limit(1)
    if (!existing) throw new Error('industrial project type not found after insert')
    id = existing.id
  }

  for (const locale of LOCALES) {
    await db
      .insert(projectTypeTranslations)
      .values({
        projectTypeId: id,
        locale,
        name: INDUSTRIAL_TYPE.name[locale],
        description: INDUSTRIAL_TYPE.description[locale],
      })
      .onConflictDoNothing({
        target: [projectTypeTranslations.projectTypeId, projectTypeTranslations.locale],
      })
  }

  return id
}

async function ensureTemplates(db: Database, typeIds: Map<string, string>): Promise<void> {
  for (const seed of TEMPLATE_SEEDS) {
    const projectTypeId = typeIds.get(seed.typeCode)
    if (!projectTypeId) throw new Error(`missing project type ${seed.typeCode}`)

    const scene = createTemplateScene(seed.typeCode)
    const [inserted] = await db
      .insert(sceneTemplates)
      .values({
        key: seed.key,
        projectTypeId,
        scene: scene as unknown as Record<string, unknown>,
        schemaVersion: 2,
        isDefault: true,
        isActive: true,
        sortOrder: 0,
      })
      .onConflictDoNothing({ target: sceneTemplates.key })
      .returning({ id: sceneTemplates.id })

    let id = inserted?.id
    if (!id) {
      const [existing] = await db
        .select({ id: sceneTemplates.id })
        .from(sceneTemplates)
        .where(eq(sceneTemplates.key, seed.key))
        .limit(1)
      if (!existing) throw new Error(`scene template ${seed.key} not found after insert`)
      id = existing.id
    }

    for (const locale of LOCALES) {
      await db
        .insert(sceneTemplateTranslations)
        .values({ templateId: id, locale, name: seed.name[locale], description: null })
        .onConflictDoNothing({
          target: [sceneTemplateTranslations.templateId, sceneTemplateTranslations.locale],
        })
    }
  }
}

/**
 * 翻译表以 languages 为外键；空库（本地验证）先补齐 14 种语言。
 * 只插入缺失行，不覆盖线上已有语言配置。
 */
async function ensureLanguages(db: Database): Promise<void> {
  for (const language of SEED_LANGUAGES) {
    await db
      .insert(languages)
      .values({ ...language, isEnabled: true })
      .onConflictDoNothing({ target: languages.code })
  }
}

/**
 * 旧代码模板挂靠在 generic / appliance / interior 三个基础类型上。
 * 空库（本地验证）先补建类型行；已存在时保持原配置不动。
 */
async function ensureBaseTypes(db: Database): Promise<void> {
  for (const seed of PROJECT_TYPE_SEEDS) {
    const [inserted] = await db
      .insert(projectTypes)
      .values({
        code: seed.code,
        unit: seed.unit,
        displayUnit: seed.displayUnit,
        gridSize: String(seed.gridSize),
        config: seed.config,
        defaultScene: seed.defaultScene,
        isActive: true,
        sortOrder: seed.sortOrder,
      })
      .onConflictDoNothing({ target: projectTypes.code })
      .returning({ id: projectTypes.id })

    if (!inserted) continue

    await db
      .insert(projectTypeTranslations)
      .values({
        projectTypeId: inserted.id,
        locale: 'zh-CN',
        name: seed.name,
        description: seed.description,
      })
      .onConflictDoNothing({
        target: [projectTypeTranslations.projectTypeId, projectTypeTranslations.locale],
      })
  }
}

export async function seedB1Content(db: Database): Promise<void> {
  await ensureLanguages(db)
  await ensureBaseTypes(db)

  const industrialId = await ensureIndustrialType(db)

  const rows = await db.select({ id: projectTypes.id, code: projectTypes.code }).from(projectTypes)
  const typeIds = new Map(rows.map((row) => [row.code, row.id]))
  typeIds.set('industrial', industrialId)

  await ensureTemplates(db, typeIds)
}

async function main() {
  const { db, pool } = createDatabase(readDatabaseUrl())
  try {
    await seedB1Content(db)
    console.log('B1 内容准备完成：industrial 类型、5 分类 ×14 语言、3 套旧模板（幂等）。')
  } finally {
    await pool.end()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
