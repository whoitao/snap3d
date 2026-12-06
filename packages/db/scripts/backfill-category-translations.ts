/**
 * B4 C4.2：为历史素材分类补齐 14 语言名称（默认 dry-run，`--apply` 才写库）。
 *
 * 只补 project_types.config.assetCategories 里缺少 translations 的分类；
 * 已有译文不覆盖，重复执行幂等。
 *
 * 用法：
 *   pnpm --filter @snap3d/db backfill:categories            # 打印计划
 *   pnpm --filter @snap3d/db backfill:categories -- --apply # 确认后写库
 */
import { eq } from 'drizzle-orm'

import type { Database } from '../src/client'
import { createDatabase } from '../src/client'
import { readDatabaseUrl } from '../src/env'
import { projectTypes } from '../src/schema'

const APPLY = process.argv.includes('--apply')

type Localized = Record<string, string>

const CATEGORY_TRANSLATIONS: Record<string, Localized> = {
  wall: {
    'zh-CN': '墙面',
    'zh-TW': '牆面',
    'en-US': 'Wall',
    'ja-JP': '壁',
    'ko-KR': '벽',
    'fr-FR': 'Mur',
    'de-DE': 'Wand',
    'es-ES': 'Pared',
    'pt-BR': 'Parede',
    'ru-RU': 'Стена',
    'ar-SA': 'جدار',
    'hi-IN': 'दीवार',
    'id-ID': 'Dinding',
    'vi-VN': 'Tường',
  },
  floor: {
    'zh-CN': '地面',
    'zh-TW': '地面',
    'en-US': 'Floor',
    'ja-JP': '床',
    'ko-KR': '바닥',
    'fr-FR': 'Sol',
    'de-DE': 'Boden',
    'es-ES': 'Suelo',
    'pt-BR': 'Piso',
    'ru-RU': 'Пол',
    'ar-SA': 'أرضية',
    'hi-IN': 'फर्श',
    'id-ID': 'Lantai',
    'vi-VN': 'Sàn',
  },
  furniture: {
    'zh-CN': '家具',
    'zh-TW': '家具',
    'en-US': 'Furniture',
    'ja-JP': '家具',
    'ko-KR': '가구',
    'fr-FR': 'Mobilier',
    'de-DE': 'Möbel',
    'es-ES': 'Mobiliario',
    'pt-BR': 'Móveis',
    'ru-RU': 'Мебель',
    'ar-SA': 'أثاث',
    'hi-IN': 'फर्नीचर',
    'id-ID': 'Furnitur',
    'vi-VN': 'Nội thất',
  },
  decor: {
    'zh-CN': '装饰',
    'zh-TW': '裝飾',
    'en-US': 'Decor',
    'ja-JP': '装飾',
    'ko-KR': '장식',
    'fr-FR': 'Décoration',
    'de-DE': 'Dekoration',
    'es-ES': 'Decoración',
    'pt-BR': 'Decoração',
    'ru-RU': 'Декор',
    'ar-SA': 'ديكور',
    'hi-IN': 'सजावट',
    'id-ID': 'Dekorasi',
    'vi-VN': 'Trang trí',
  },
  body: {
    'zh-CN': '柜体',
    'zh-TW': '櫃體',
    'en-US': 'Cabinet',
    'ja-JP': 'キャビネット',
    'ko-KR': '캐비닛',
    'fr-FR': 'Caisson',
    'de-DE': 'Korpus',
    'es-ES': 'Cuerpo',
    'pt-BR': 'Corpo',
    'ru-RU': 'Корпус',
    'ar-SA': 'هيكل',
    'hi-IN': 'कैबिनेट',
    'id-ID': 'Kabinet',
    'vi-VN': 'Thân tủ',
  },
  door: {
    'zh-CN': '门体',
    'zh-TW': '門體',
    'en-US': 'Door',
    'ja-JP': 'ドア',
    'ko-KR': '도어',
    'fr-FR': 'Porte',
    'de-DE': 'Tür',
    'es-ES': 'Puerta',
    'pt-BR': 'Porta',
    'ru-RU': 'Дверь',
    'ar-SA': 'باب',
    'hi-IN': 'दरवाज़ा',
    'id-ID': 'Pintu',
    'vi-VN': 'Cửa',
  },
  parts: {
    'zh-CN': '配件',
    'zh-TW': '配件',
    'en-US': 'Parts',
    'ja-JP': '部品',
    'ko-KR': '부품',
    'fr-FR': 'Pièces',
    'de-DE': 'Teile',
    'es-ES': 'Piezas',
    'pt-BR': 'Peças',
    'ru-RU': 'Детали',
    'ar-SA': 'أجزاء',
    'hi-IN': 'पुर्ज़े',
    'id-ID': 'Suku cadang',
    'vi-VN': 'Phụ tùng',
  },
  basic: {
    'zh-CN': '基础几何',
    'zh-TW': '基礎幾何',
    'en-US': 'Basic geometry',
    'ja-JP': '基本図形',
    'ko-KR': '기본 도형',
    'fr-FR': 'Géométrie de base',
    'de-DE': 'Grundgeometrie',
    'es-ES': 'Geometría básica',
    'pt-BR': 'Geometria básica',
    'ru-RU': 'Базовая геометрия',
    'ar-SA': 'هندسة أساسية',
    'hi-IN': 'मूल ज्यामिति',
    'id-ID': 'Geometri dasar',
    'vi-VN': 'Hình học cơ bản',
  },
}

interface CategoryRecord {
  key: string
  name: string
  translations?: Record<string, string>
}

export async function backfillCategoryTranslations(db: Database): Promise<{
  updatedTypes: Array<{ code: string; categories: string[] }>
}> {
  const rows = await db
    .select({ id: projectTypes.id, code: projectTypes.code, config: projectTypes.config })
    .from(projectTypes)

  const updatedTypes: Array<{ code: string; categories: string[] }> = []

  for (const row of rows) {
    const config = row.config as Record<string, unknown>
    const categories = Array.isArray(config.assetCategories)
      ? (config.assetCategories as CategoryRecord[])
      : []
    const changed: string[] = []
    const next = categories.map((category) => {
      const translations = CATEGORY_TRANSLATIONS[category.key]
      if (!translations) return category

      const merged = { ...(category.translations ?? {}) }
      let touched = false
      for (const [locale, value] of Object.entries(translations)) {
        if (!merged[locale]?.trim()) {
          merged[locale] = value
          touched = true
        }
      }
      if (!touched) return category
      changed.push(category.key)
      return { ...category, translations: merged }
    })

    if (changed.length === 0) continue
    updatedTypes.push({ code: row.code, categories: changed })
    if (APPLY) {
      await db
        .update(projectTypes)
        .set({ config: { ...config, assetCategories: next }, updatedAt: new Date() })
        .where(eq(projectTypes.id, row.id))
    }
  }

  return { updatedTypes }
}

async function main() {
  const { db, pool } = createDatabase(readDatabaseUrl())
  try {
    const result = await backfillCategoryTranslations(db)
    console.log(`[backfill-categories] mode=${APPLY ? 'apply' : 'dry-run'}`)
    for (const type of result.updatedTypes) {
      console.log(`  ${type.code}: ${type.categories.join(', ')}`)
    }
    if (result.updatedTypes.length === 0) console.log('  nothing to update')
    if (!APPLY) console.log('[backfill-categories] dry-run 完成，未写库。确认后加 --apply。')
  } finally {
    await pool.end()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
