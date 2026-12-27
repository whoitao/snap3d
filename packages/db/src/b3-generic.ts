import type { B3AssetSeed, Localized } from './b3-shared'
import {
  composite,
  groupNode,
  localizedName,
  meshBox,
  meshCylinder,
  meshRoundedBox,
} from './b3-shared'

/**
 * B3 通用内容补 6 行：basic 3 / furniture 2 / decor 1。
 * 与既有 12 行合计 18；全部按米建模。
 */

const NOUNS = {
  cone: {
    'zh-CN': '圆锥体',
    'zh-TW': '圓錐體',
    'en-US': 'Cone',
    'ja-JP': '円錐',
    'ko-KR': '원뿔',
    'fr-FR': 'Cône',
    'de-DE': 'Kegel',
    'es-ES': 'Cono',
    'pt-BR': 'Cone',
    'ru-RU': 'Конус',
    'ar-SA': 'مخروط',
    'hi-IN': 'शंकु',
    'id-ID': 'Kerucut',
    'vi-VN': 'Hình nón',
  },
  plane: {
    'zh-CN': '平面',
    'zh-TW': '平面',
    'en-US': 'Plane',
    'ja-JP': '平面',
    'ko-KR': '평면',
    'fr-FR': 'Plan',
    'de-DE': 'Ebene',
    'es-ES': 'Plano',
    'pt-BR': 'Plano',
    'ru-RU': 'Плоскость',
    'ar-SA': 'مستوٍ',
    'hi-IN': 'तल',
    'id-ID': 'Bidang',
    'vi-VN': 'Mặt phẳng',
  },
  roundedBox: {
    'zh-CN': '圆角方块',
    'zh-TW': '圓角方塊',
    'en-US': 'Rounded Box',
    'ja-JP': '角丸立方体',
    'ko-KR': '둥근 상자',
    'fr-FR': 'Boîte arrondie',
    'de-DE': 'Abgerundeter Würfel',
    'es-ES': 'Caja redondeada',
    'pt-BR': 'Caixa arredondada',
    'ru-RU': 'Скруглённый куб',
    'ar-SA': 'صندوق مستدير',
    'hi-IN': 'गोल कोना बॉक्स',
    'id-ID': 'Kotak membulat',
    'vi-VN': 'Hộp bo góc',
  },
  shelf: {
    'zh-CN': '置物架',
    'zh-TW': '置物架',
    'en-US': 'Shelf Unit',
    'ja-JP': 'シェルフ',
    'ko-KR': '선반',
    'fr-FR': 'Étagère',
    'de-DE': 'Regal',
    'es-ES': 'Estante',
    'pt-BR': 'Estante',
    'ru-RU': 'Стеллаж',
    'ar-SA': 'رف',
    'hi-IN': 'शेल्फ',
    'id-ID': 'Rak',
    'vi-VN': 'Giá kệ',
  },
  bed: {
    'zh-CN': '床',
    'zh-TW': '床',
    'en-US': 'Bed',
    'ja-JP': 'ベッド',
    'ko-KR': '침대',
    'fr-FR': 'Lit',
    'de-DE': 'Bett',
    'es-ES': 'Cama',
    'pt-BR': 'Cama',
    'ru-RU': 'Кровать',
    'ar-SA': 'سرير',
    'hi-IN': 'बिस्तर',
    'id-ID': 'Tempat tidur',
    'vi-VN': 'Giường',
  },
  floorLamp: {
    'zh-CN': '落地灯',
    'zh-TW': '落地燈',
    'en-US': 'Floor Lamp',
    'ja-JP': 'フロアランプ',
    'ko-KR': '플로어 램프',
    'fr-FR': 'Lampadaire',
    'de-DE': 'Stehlampe',
    'es-ES': 'Lámpara de pie',
    'pt-BR': 'Luminária de piso',
    'ru-RU': 'Торшер',
    'ar-SA': 'مصباح أرضي',
    'hi-IN': 'फ़्लोर लैंप',
    'id-ID': 'Lampu lantai',
    'vi-VN': 'Đèn sàn',
  },
} as const satisfies Record<string, Localized>

function asset(
  key: string,
  category: string,
  noun: Localized,
  spec: string,
  geometry: B3AssetSeed['geometry'],
  options: Pick<B3AssetSeed, 'materialKey' | 'familyKey' | 'variantParams' | 'tags' | 'sortOrder'>,
): B3AssetSeed {
  return {
    key: `generic.${key}`,
    projectType: 'generic',
    category,
    materialKey: options.materialKey,
    familyKey: options.familyKey,
    variantParams: options.variantParams,
    tags: options.tags,
    name: localizedName(noun, spec),
    geometry,
    sortOrder: options.sortOrder,
  }
}

const BASIC: B3AssetSeed[] = [
  asset(
    'basic.cone',
    'basic',
    NOUNS.cone,
    'Ø60×60 cm',
    {
      kind: 'primitive',
      shape: 'cone',
      params: { radius: 0.3, height: 0.6, arcAngle: 360, radialSegments: 32 },
    },
    {
      materialKey: 'plastic.white',
      familyKey: 'generic.basic.cone',
      variantParams: { radius: 0.3, height: 0.6 },
      tags: ['基础', '圆锥'],
      sortOrder: 501,
    },
  ),
  asset(
    'basic.plane',
    'basic',
    NOUNS.plane,
    '100×100 cm',
    {
      kind: 'primitive',
      shape: 'plane',
      params: { width: 1, height: 1 },
    },
    {
      materialKey: 'plastic.white',
      familyKey: 'generic.basic.plane',
      variantParams: { width: 1, height: 1 },
      tags: ['基础', '平面'],
      sortOrder: 502,
    },
  ),
  asset(
    'basic.rounded-box',
    'basic',
    NOUNS.roundedBox,
    '60×60×60 cm',
    {
      kind: 'primitive',
      shape: 'roundedBox',
      params: { width: 0.6, height: 0.6, depth: 0.6, radius: 0.05, segments: 4 },
    },
    {
      materialKey: 'plastic.white',
      familyKey: 'generic.basic.rounded-box',
      variantParams: { width: 0.6, height: 0.6, depth: 0.6, radius: 0.05 },
      tags: ['基础', '圆角'],
      sortOrder: 503,
    },
  ),
]

const FURNITURE: B3AssetSeed[] = [
  asset(
    'furniture.shelf',
    'furniture',
    NOUNS.shelf,
    '80×180×30 cm',
    composite([
      groupNode('g_main', 'Shelf'),
      meshBox('m_side_l', 'Side Left', [-0.38, 0.9, 0], [0.04, 1.8, 0.3], 'g_main'),
      meshBox('m_side_r', 'Side Right', [0.38, 0.9, 0], [0.04, 1.8, 0.3], 'g_main'),
      meshBox('m_shelf_1', 'Shelf 1', [0, 0.02, 0], [0.72, 0.04, 0.3], 'g_main'),
      meshBox('m_shelf_2', 'Shelf 2', [0, 0.46, 0], [0.72, 0.03, 0.3], 'g_main'),
      meshBox('m_shelf_3', 'Shelf 3', [0, 0.9, 0], [0.72, 0.03, 0.3], 'g_main'),
      meshBox('m_shelf_4', 'Shelf 4', [0, 1.34, 0], [0.72, 0.03, 0.3], 'g_main'),
      meshBox('m_top', 'Top', [0, 1.79, 0], [0.8, 0.02, 0.3], 'g_main'),
    ]),
    {
      materialKey: 'wood.oak',
      familyKey: 'generic.furniture.shelf',
      variantParams: { width: 0.8, height: 1.8, depth: 0.3, shelves: 4 },
      tags: ['家具', '架子'],
      sortOrder: 504,
    },
  ),
  asset(
    'furniture.bed',
    'furniture',
    NOUNS.bed,
    '160×200 cm',
    composite([
      groupNode('g_main', 'Bed'),
      meshBox('m_frame', 'Frame', [0, 0.16, 0], [1.6, 0.32, 2.0], 'g_main'),
      meshBox('m_mattress', 'Mattress', [0, 0.42, 0], [1.54, 0.2, 1.94], 'g_main'),
      meshRoundedBox('m_pillow', 'Pillow', [0, 0.57, -0.72], [0.6, 0.12, 0.36], 'g_main', 0.05),
      meshBox('m_headboard', 'Headboard', [0, 0.6, -0.98], [1.6, 0.9, 0.06], 'g_main'),
    ]),
    {
      materialKey: 'fabric.linen',
      familyKey: 'generic.furniture.bed',
      variantParams: { width: 1.6, depth: 2.0, mattress: 0.2 },
      tags: ['家具', '床'],
      sortOrder: 505,
    },
  ),
]

const DECOR: B3AssetSeed[] = [
  asset(
    'decor.floor-lamp',
    'decor',
    NOUNS.floorLamp,
    'Ø40×160 cm',
    composite([
      groupNode('g_main', 'Floor Lamp'),
      meshCylinder('m_base', 'Base', [0, 0.02, 0], 0.2, 0.04, 'g_main'),
      meshCylinder('m_stem', 'Stem', [0, 0.8, 0], 0.015, 1.56, 'g_main'),
      meshCylinder('m_shade', 'Shade', [0, 1.5, 0], 0.2, 0.28, 'g_main'),
    ]),
    {
      materialKey: 'metal.brushed',
      familyKey: 'generic.decor.floor-lamp',
      variantParams: { height: 1.6, shadeDiameter: 0.4 },
      tags: ['装饰', '灯'],
      sortOrder: 506,
    },
  ),
]

export const B3_GENERIC_ASSETS: B3AssetSeed[] = [...BASIC, ...FURNITURE, ...DECOR]

export const B3_GENERIC_CATEGORY_TARGETS = {
  basic: 3,
  furniture: 2,
  decor: 1,
} as const
