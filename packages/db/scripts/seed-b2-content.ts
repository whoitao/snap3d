import {
  DEFAULT_MATERIAL_PARAMS,
  computeAssetMetrics,
  type AssetGeometry,
  type MaterialParams,
} from '@snap3d/shared'
import {
  DEFAULT_SCENE_V3_PRESENTATION,
  composeSceneV3,
  createIndustrialTemplateScene,
  type IndustrialTemplateVariant,
} from '@snap3d/scene'
import { eq } from 'drizzle-orm'

import type { Database } from '../src/client'
import { createDatabase } from '../src/client'
import { readDatabaseUrl } from '../src/env'
import {
  assetPresetTranslations,
  assetPresets,
  environmentTranslations,
  environments,
  languages,
  materialTranslations,
  materials,
  projectTypes,
  sceneTemplateTranslations,
  sceneTemplates,
} from '../src/schema'

/**
 * B2 内容准备（C2.3–C2.5）：只写指定 key 的增量数据，可重复执行。
 *
 * - 6 个工程材质 + 3 个棚拍环境（14 语言名称）
 * - industrial 白名单改为 12 材质 / 3 环境
 * - 24 个紧固件 SKU（14 语言名称、family_key、variant_params、bbox/锚点/指标）
 * - 2 个 B3 占位素材（variant_params.placeholder=true）
 * - 3 套工业模板（v3 场景 + 14 语言名称），单件检视台为默认
 *
 * 缩略图不在此脚本写库：由后台渲染流程或 scripts/render-b2-thumbnails 生成本地文件后回填。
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

const ENGINEERING_MATERIALS: Array<{
  key: string
  params: Record<string, unknown>
  name: Localized
}> = [
  {
    key: 'metal.castIron',
    params: { baseColor: '#4a4b4d', metalness: 0.55, roughness: 0.78 },
    name: {
      'zh-CN': '铸铁',
      'zh-TW': '鑄鐵',
      'en-US': 'Cast Iron',
      'ja-JP': '鋳鉄',
      'ko-KR': '주철',
      'fr-FR': 'Fonte',
      'de-DE': 'Gusseisen',
      'es-ES': 'Hierro fundido',
      'pt-BR': 'Ferro fundido',
      'ru-RU': 'Чугун',
      'ar-SA': 'حديد زهر',
      'hi-IN': 'कच्चा लोहा',
      'id-ID': 'Besi cor',
      'vi-VN': 'Gang',
    },
  },
  {
    key: 'metal.blackened',
    params: { baseColor: '#2c2f33', metalness: 0.85, roughness: 0.46 },
    name: {
      'zh-CN': '发黑钢',
      'zh-TW': '發黑鋼',
      'en-US': 'Blackened Steel',
      'ja-JP': '黒染め鋼',
      'ko-KR': '흑색 처리 강',
      'fr-FR': 'Acier noirci',
      'de-DE': 'Brünierter Stahl',
      'es-ES': 'Acero pavonado',
      'pt-BR': 'Aço escurecido',
      'ru-RU': 'Чернёная сталь',
      'ar-SA': 'فولاذ مسود',
      'hi-IN': 'ब्लैकन्ड स्टील',
      'id-ID': 'Baja dihitamkan',
      'vi-VN': 'Thép nhuộm đen',
    },
  },
  {
    key: 'metal.anodized',
    params: { baseColor: '#b8bec6', metalness: 0.74, roughness: 0.4 },
    name: {
      'zh-CN': '阳极氧化铝',
      'zh-TW': '陽極氧化鋁',
      'en-US': 'Anodized Aluminum',
      'ja-JP': 'アルマイトアルミ',
      'ko-KR': '아노다이징 알루미늄',
      'fr-FR': 'Aluminium anodisé',
      'de-DE': 'Eloxiertes Aluminium',
      'es-ES': 'Aluminio anodizado',
      'pt-BR': 'Alumínio anodizado',
      'ru-RU': 'Анодированный алюминий',
      'ar-SA': 'ألمنيوم مؤكسد',
      'hi-IN': 'एनोडाइज़्ड एल्युमिनियम',
      'id-ID': 'Aluminium anodisasi',
      'vi-VN': 'Nhôm anodized',
    },
  },
  {
    key: 'plastic.pom',
    params: { baseColor: '#eeeae1', metalness: 0, roughness: 0.34 },
    name: {
      'zh-CN': 'POM 工程塑料',
      'zh-TW': 'POM 工程塑膠',
      'en-US': 'POM Plastic',
      'ja-JP': 'POM樹脂',
      'ko-KR': 'POM 플라스틱',
      'fr-FR': 'Plastique POM',
      'de-DE': 'POM-Kunststoff',
      'es-ES': 'Plástico POM',
      'pt-BR': 'Plástico POM',
      'ru-RU': 'Пластик POM',
      'ar-SA': 'بلاستيك POM',
      'hi-IN': 'POM प्लास्टिक',
      'id-ID': 'Plastik POM',
      'vi-VN': 'Nhựa POM',
    },
  },
  {
    key: 'rubber.nbr',
    params: { baseColor: '#1c1d1f', metalness: 0, roughness: 0.9 },
    name: {
      'zh-CN': 'NBR 耐油橡胶',
      'zh-TW': 'NBR 耐油橡膠',
      'en-US': 'NBR Rubber',
      'ja-JP': 'NBRゴム',
      'ko-KR': 'NBR 고무',
      'fr-FR': 'Caoutchouc NBR',
      'de-DE': 'NBR-Gummi',
      'es-ES': 'Caucho NBR',
      'pt-BR': 'Borracha NBR',
      'ru-RU': 'Резина NBR',
      'ar-SA': 'مطاط NBR',
      'hi-IN': 'NBR रबर',
      'id-ID': 'Karet NBR',
      'vi-VN': 'Cao su NBR',
    },
  },
  {
    key: 'metal.brass',
    params: { baseColor: '#b08d57', metalness: 0.9, roughness: 0.28 },
    name: {
      'zh-CN': '黄铜',
      'zh-TW': '黃銅',
      'en-US': 'Brass',
      'ja-JP': '黄銅',
      'ko-KR': '황동',
      'fr-FR': 'Laiton',
      'de-DE': 'Messing',
      'es-ES': 'Latón',
      'pt-BR': 'Latão',
      'ru-RU': 'Латунь',
      'ar-SA': 'نحاس أصفر',
      'hi-IN': 'पीतल',
      'id-ID': 'Kuningan',
      'vi-VN': 'Đồng thau',
    },
  },
]

const INDUSTRIAL_STUDIOS: Array<{
  key: string
  sortOrder: number
  config: Record<string, unknown>
  name: Localized
}> = [
  {
    key: 'studio.inspection',
    sortOrder: 6,
    config: {
      background: { type: 'color', color: '#c9ccd1', from: '#c9ccd1', to: '#e4e6e9' },
      exposure: 1,
      toneMapping: 'Neutral',
      ground: true,
      environmentIntensity: 1,
      lights: [
        {
          kind: 'hemisphere',
          color: '#ffffff',
          intensity: 0.85,
          position: [0, 5, 0],
          castShadow: false,
        },
        {
          kind: 'directional',
          color: '#ffffff',
          intensity: 2.4,
          position: [2, 3, 2.5],
          castShadow: true,
        },
        {
          kind: 'directional',
          color: '#dfe8ff',
          intensity: 0.85,
          position: [-2.5, 1.8, 1.5],
          castShadow: false,
        },
        {
          kind: 'directional',
          color: '#ffffff',
          intensity: 1.5,
          position: [0, 2.2, -3],
          castShadow: false,
        },
      ],
    },
    name: {
      'zh-CN': '检视台棚拍',
      'zh-TW': '檢視台棚拍',
      'en-US': 'Inspection Studio',
      'ja-JP': '検査スタジオ',
      'ko-KR': '검사 스튜디오',
      'fr-FR': "Studio d'inspection",
      'de-DE': 'Prüfstudio',
      'es-ES': 'Estudio de inspección',
      'pt-BR': 'Estúdio de inspeção',
      'ru-RU': 'Инспекционная студия',
      'ar-SA': 'استوديو فحص',
      'hi-IN': 'निरीक्षण स्टूडियो',
      'id-ID': 'Studio inspeksi',
      'vi-VN': 'Studio kiểm tra',
    },
  },
  {
    key: 'studio.darkmetal',
    sortOrder: 7,
    config: {
      background: { type: 'gradient', color: '#0b0c0e', from: '#0b0c0e', to: '#1b1e23' },
      exposure: 0.95,
      toneMapping: 'ACESFilmic',
      ground: true,
      environmentIntensity: 1,
      lights: [
        {
          kind: 'hemisphere',
          color: '#9fb6d9',
          intensity: 0.28,
          position: [0, 5, 0],
          castShadow: false,
        },
        {
          kind: 'spot',
          color: '#ffffff',
          intensity: 5.5,
          position: [2.2, 3.2, 2],
          castShadow: true,
        },
        {
          kind: 'point',
          color: '#8fb8ff',
          intensity: 2.6,
          position: [-1.8, 2, -1.8],
          castShadow: false,
        },
      ],
    },
    name: {
      'zh-CN': '暗调金属棚',
      'zh-TW': '暗調金屬棚',
      'en-US': 'Dark Metal Studio',
      'ja-JP': 'ダークメタルスタジオ',
      'ko-KR': '다크 메탈 스튜디오',
      'fr-FR': 'Studio métal sombre',
      'de-DE': 'Dark-Metal-Studio',
      'es-ES': 'Estudio de metal oscuro',
      'pt-BR': 'Estúdio de metal escuro',
      'ru-RU': 'Тёмная металлическая студия',
      'ar-SA': 'استوديو معدن داكن',
      'hi-IN': 'डार्क मेटल स्टूडियो',
      'id-ID': 'Studio logam gelap',
      'vi-VN': 'Studio kim loại tối',
    },
  },
  {
    key: 'studio.workshop',
    sortOrder: 8,
    config: {
      background: { type: 'gradient', color: '#8fa4b8', from: '#8fa4b8', to: '#dfe7ee' },
      exposure: 1.1,
      toneMapping: 'AgX',
      ground: true,
      environmentIntensity: 1,
      lights: [
        {
          kind: 'hemisphere',
          color: '#dceeff',
          intensity: 0.9,
          position: [0, 6, 0],
          castShadow: false,
        },
        {
          kind: 'directional',
          color: '#fff1dc',
          intensity: 2.8,
          position: [4, 5, 1],
          castShadow: true,
        },
        {
          kind: 'directional',
          color: '#cfe0ff',
          intensity: 0.65,
          position: [-3, 2, 2],
          castShadow: false,
        },
      ],
    },
    name: {
      'zh-CN': '车间侧光',
      'zh-TW': '車間側光',
      'en-US': 'Workshop Side Light',
      'ja-JP': '工房サイドライト',
      'ko-KR': '작업장 측광',
      'fr-FR': "Lumière latérale d'atelier",
      'de-DE': 'Werkstatt-Seitenlicht',
      'es-ES': 'Luz lateral de taller',
      'pt-BR': 'Luz lateral de oficina',
      'ru-RU': 'Боковой свет мастерской',
      'ar-SA': 'إضاءة جانبية لورشة',
      'hi-IN': 'कार्यशाला साइड लाइट',
      'id-ID': 'Cahaya samping bengkel',
      'vi-VN': 'Ánh sáng bên xưởng',
    },
  },
]

/** B2 后 industrial 白名单：6 个保留 + 6 个工程材质；3 个工业棚拍。 */
const INDUSTRIAL_MATERIAL_KEYS = [
  'metal.brushed',
  'metal.polished',
  'metal.blackened',
  'metal.anodized',
  'metal.castIron',
  'metal.brass',
  'plastic.white',
  'plastic.black',
  'plastic.pom',
  'rubber.black',
  'rubber.nbr',
  'glass.clear',
]

const INDUSTRIAL_ENVIRONMENT_KEYS = ['studio.inspection', 'studio.darkmetal', 'studio.workshop']

type FastenerFamily =
  'hex_bolt' | 'socket_cap' | 'pan' | 'countersunk' | 'set_screw' | 'nut' | 'washer' | 'stud'

interface FastenerSku {
  family: FastenerFamily
  size: string
  diameter: number
  pitch: number
  length: number
  threadLength: number
  partType: 'bolt' | 'screw' | 'setScrew' | 'stud' | 'nut' | 'washer'
  headType: 'hex' | 'socket' | 'pan' | 'countersunk' | 'set'
  standard: string
  materialKey: string
}

const SKUS: FastenerSku[] = [
  // 7 六角螺栓
  {
    family: 'hex_bolt',
    size: 'm3x12',
    diameter: 3,
    pitch: 0.5,
    length: 12,
    threadLength: 8,
    partType: 'bolt',
    headType: 'hex',
    standard: 'ISO 4014',
    materialKey: 'metal.brushed',
  },
  {
    family: 'hex_bolt',
    size: 'm4x16',
    diameter: 4,
    pitch: 0.7,
    length: 16,
    threadLength: 10,
    partType: 'bolt',
    headType: 'hex',
    standard: 'ISO 4014',
    materialKey: 'metal.brushed',
  },
  {
    family: 'hex_bolt',
    size: 'm5x20',
    diameter: 5,
    pitch: 0.8,
    length: 20,
    threadLength: 13,
    partType: 'bolt',
    headType: 'hex',
    standard: 'ISO 4014',
    materialKey: 'metal.brushed',
  },
  {
    family: 'hex_bolt',
    size: 'm6x25',
    diameter: 6,
    pitch: 1,
    length: 25,
    threadLength: 16,
    partType: 'bolt',
    headType: 'hex',
    standard: 'ISO 4014',
    materialKey: 'metal.brushed',
  },
  {
    family: 'hex_bolt',
    size: 'm8x30',
    diameter: 8,
    pitch: 1.25,
    length: 30,
    threadLength: 22,
    partType: 'bolt',
    headType: 'hex',
    standard: 'ISO 4014',
    materialKey: 'metal.brushed',
  },
  {
    family: 'hex_bolt',
    size: 'm10x40',
    diameter: 10,
    pitch: 1.5,
    length: 40,
    threadLength: 26,
    partType: 'bolt',
    headType: 'hex',
    standard: 'ISO 4014',
    materialKey: 'metal.brushed',
  },
  {
    family: 'hex_bolt',
    size: 'm12x50',
    diameter: 12,
    pitch: 1.75,
    length: 50,
    threadLength: 32,
    partType: 'bolt',
    headType: 'hex',
    standard: 'ISO 4014',
    materialKey: 'metal.brushed',
  },
  // 4 内六角
  {
    family: 'socket_cap',
    size: 'm4x16',
    diameter: 4,
    pitch: 0.7,
    length: 16,
    threadLength: 10,
    partType: 'screw',
    headType: 'socket',
    standard: 'ISO 4762',
    materialKey: 'metal.blackened',
  },
  {
    family: 'socket_cap',
    size: 'm5x20',
    diameter: 5,
    pitch: 0.8,
    length: 20,
    threadLength: 13,
    partType: 'screw',
    headType: 'socket',
    standard: 'ISO 4762',
    materialKey: 'metal.blackened',
  },
  {
    family: 'socket_cap',
    size: 'm6x25',
    diameter: 6,
    pitch: 1,
    length: 25,
    threadLength: 16,
    partType: 'screw',
    headType: 'socket',
    standard: 'ISO 4762',
    materialKey: 'metal.blackened',
  },
  {
    family: 'socket_cap',
    size: 'm8x30',
    diameter: 8,
    pitch: 1.25,
    length: 30,
    threadLength: 22,
    partType: 'screw',
    headType: 'socket',
    standard: 'ISO 4762',
    materialKey: 'metal.blackened',
  },
  // 2 盘头
  {
    family: 'pan',
    size: 'm4x16',
    diameter: 4,
    pitch: 0.7,
    length: 16,
    threadLength: 10,
    partType: 'screw',
    headType: 'pan',
    standard: 'ISO 1580',
    materialKey: 'metal.anodized',
  },
  {
    family: 'pan',
    size: 'm6x20',
    diameter: 6,
    pitch: 1,
    length: 20,
    threadLength: 14,
    partType: 'screw',
    headType: 'pan',
    standard: 'ISO 1580',
    materialKey: 'metal.anodized',
  },
  // 2 沉头
  {
    family: 'countersunk',
    size: 'm5x20',
    diameter: 5,
    pitch: 0.8,
    length: 20,
    threadLength: 13,
    partType: 'screw',
    headType: 'countersunk',
    standard: 'ISO 10642',
    materialKey: 'metal.anodized',
  },
  {
    family: 'countersunk',
    size: 'm8x30',
    diameter: 8,
    pitch: 1.25,
    length: 30,
    threadLength: 22,
    partType: 'screw',
    headType: 'countersunk',
    standard: 'ISO 10642',
    materialKey: 'metal.anodized',
  },
  // 2 紧定
  {
    family: 'set_screw',
    size: 'm6x10',
    diameter: 6,
    pitch: 1,
    length: 10,
    threadLength: 10,
    partType: 'setScrew',
    headType: 'set',
    standard: 'ISO 4026',
    materialKey: 'metal.blackened',
  },
  {
    family: 'set_screw',
    size: 'm8x12',
    diameter: 8,
    pitch: 1.25,
    length: 12,
    threadLength: 12,
    partType: 'setScrew',
    headType: 'set',
    standard: 'ISO 4026',
    materialKey: 'metal.blackened',
  },
  // 3 螺母
  {
    family: 'nut',
    size: 'm6',
    diameter: 6,
    pitch: 1,
    length: 5.2,
    threadLength: 0,
    partType: 'nut',
    headType: 'hex',
    standard: 'ISO 4032',
    materialKey: 'metal.brushed',
  },
  {
    family: 'nut',
    size: 'm8',
    diameter: 8,
    pitch: 1.25,
    length: 6.8,
    threadLength: 0,
    partType: 'nut',
    headType: 'hex',
    standard: 'ISO 4032',
    materialKey: 'metal.brushed',
  },
  {
    family: 'nut',
    size: 'm10',
    diameter: 10,
    pitch: 1.5,
    length: 8.4,
    threadLength: 0,
    partType: 'nut',
    headType: 'hex',
    standard: 'ISO 4032',
    materialKey: 'metal.brushed',
  },
  // 3 垫圈
  {
    family: 'washer',
    size: 'm6',
    diameter: 6,
    pitch: 1,
    length: 1.6,
    threadLength: 0,
    partType: 'washer',
    headType: 'hex',
    standard: 'ISO 7089',
    materialKey: 'metal.brushed',
  },
  {
    family: 'washer',
    size: 'm8',
    diameter: 8,
    pitch: 1.25,
    length: 1.6,
    threadLength: 0,
    partType: 'washer',
    headType: 'hex',
    standard: 'ISO 7089',
    materialKey: 'metal.brushed',
  },
  {
    family: 'washer',
    size: 'm10',
    diameter: 10,
    pitch: 1.5,
    length: 2,
    threadLength: 0,
    partType: 'washer',
    headType: 'hex',
    standard: 'ISO 7089',
    materialKey: 'metal.brushed',
  },
  // 1 双头螺柱
  {
    family: 'stud',
    size: 'm8x60',
    diameter: 8,
    pitch: 1.25,
    length: 60,
    threadLength: 22,
    partType: 'stud',
    headType: 'hex',
    standard: 'ISO 898-1',
    materialKey: 'metal.brushed',
  },
]

const FAMILY_NAMES: Record<FastenerFamily, Localized> = {
  hex_bolt: {
    'zh-CN': '六角螺栓',
    'zh-TW': '六角螺栓',
    'en-US': 'Hex bolt',
    'ja-JP': '六角ボルト',
    'ko-KR': '육각 볼트',
    'fr-FR': 'Boulon hexagonal',
    'de-DE': 'Sechskantschraube',
    'es-ES': 'Perno hexagonal',
    'pt-BR': 'Parafuso sextavado',
    'ru-RU': 'Болт с шестигранной головкой',
    'ar-SA': 'برغي سداسي',
    'hi-IN': 'हेक्स बोल्ट',
    'id-ID': 'Baut heksagon',
    'vi-VN': 'Bu lông lục giác',
  },
  socket_cap: {
    'zh-CN': '内六角圆柱头螺钉',
    'zh-TW': '內六角圓柱頭螺釘',
    'en-US': 'Socket head cap screw',
    'ja-JP': '六角穴付きボルト',
    'ko-KR': '육각 소켓 볼트',
    'fr-FR': 'Vis à tête cylindrique six pans creux',
    'de-DE': 'Zylinderschraube mit Innensechskant',
    'es-ES': 'Tornillo Allen de cabeza cilíndrica',
    'pt-BR': 'Parafuso Allen cilíndrico',
    'ru-RU': 'Винт с внутренним шестигранником',
    'ar-SA': 'برغي بمقبس سداسي',
    'hi-IN': 'सॉकेट हेड कैप स्क्रू',
    'id-ID': 'Baut soket',
    'vi-VN': 'Vít đầu lục giác chìm',
  },
  pan: {
    'zh-CN': '盘头螺钉',
    'zh-TW': '盤頭螺釘',
    'en-US': 'Pan head screw',
    'ja-JP': 'なべ頭ねじ',
    'ko-KR': '팬 헤드 나사',
    'fr-FR': 'Vis à tête bombée',
    'de-DE': 'Flachkopfschraube',
    'es-ES': 'Tornillo de cabeza redonda',
    'pt-BR': 'Parafuso de cabeça panela',
    'ru-RU': 'Винт с полукруглой головкой',
    'ar-SA': 'برغي برأس مسطح',
    'hi-IN': 'पैन हेड स्क्रू',
    'id-ID': 'Sekrup kepala pan',
    'vi-VN': 'Vít đầu bằng',
  },
  countersunk: {
    'zh-CN': '沉头螺钉',
    'zh-TW': '沉頭螺釘',
    'en-US': 'Countersunk screw',
    'ja-JP': '皿頭ねじ',
    'ko-KR': '접시 머리 나사',
    'fr-FR': 'Vis à tête fraisée',
    'de-DE': 'Senkkopfschraube',
    'es-ES': 'Tornillo de cabeza avellanada',
    'pt-BR': 'Parafuso de cabeça escareada',
    'ru-RU': 'Винт с потайной головкой',
    'ar-SA': 'برغي برأس غاطس',
    'hi-IN': 'काउंटरसिंक स्क्रू',
    'id-ID': 'Sekrup kepala countersunk',
    'vi-VN': 'Vít đầu chìm',
  },
  set_screw: {
    'zh-CN': '紧定螺钉',
    'zh-TW': '緊定螺釘',
    'en-US': 'Set screw',
    'ja-JP': 'いもねじ',
    'ko-KR': '세트 스크루',
    'fr-FR': 'Vis sans tête',
    'de-DE': 'Gewindestift',
    'es-ES': 'Tornillo prisionero',
    'pt-BR': 'Parafuso sem cabeça',
    'ru-RU': 'Установочный винт',
    'ar-SA': 'برغي تثبيت',
    'hi-IN': 'सेट स्क्रू',
    'id-ID': 'Sekrup set',
    'vi-VN': 'Vít định vị',
  },
  nut: {
    'zh-CN': '六角螺母',
    'zh-TW': '六角螺母',
    'en-US': 'Hex nut',
    'ja-JP': '六角ナット',
    'ko-KR': '육각 너트',
    'fr-FR': 'Écrou hexagonal',
    'de-DE': 'Sechskantmutter',
    'es-ES': 'Tuerca hexagonal',
    'pt-BR': 'Porca sextavada',
    'ru-RU': 'Гайка шестигранная',
    'ar-SA': 'صامولة سداسية',
    'hi-IN': 'हेक्स नट',
    'id-ID': 'Mur heksagon',
    'vi-VN': 'Đai ốc lục giác',
  },
  washer: {
    'zh-CN': '平垫圈',
    'zh-TW': '平墊圈',
    'en-US': 'Flat washer',
    'ja-JP': '平ワッシャー',
    'ko-KR': '평 와셔',
    'fr-FR': 'Rondelle plate',
    'de-DE': 'Unterlegscheibe',
    'es-ES': 'Arandela plana',
    'pt-BR': 'Arruela lisa',
    'ru-RU': 'Шайба плоская',
    'ar-SA': 'حلقة معدنية مسطحة',
    'hi-IN': 'फ्लैट वॉशर',
    'id-ID': 'Ring datar',
    'vi-VN': 'Vòng đệm phẳng',
  },
  stud: {
    'zh-CN': '双头螺柱',
    'zh-TW': '雙頭螺柱',
    'en-US': 'Double-end stud',
    'ja-JP': 'スタッドボルト',
    'ko-KR': '스터드 볼트',
    'fr-FR': 'Goujon fileté',
    'de-DE': 'Gewindebolzen',
    'es-ES': 'Espárrago',
    'pt-BR': 'Prisioneiro',
    'ru-RU': 'Шпилька',
    'ar-SA': 'مسمار ملولب مزدوج',
    'hi-IN': 'डबल-एंड स्टड',
    'id-ID': 'Stud dua ujung',
    'vi-VN': 'Ty ren hai đầu',
  },
}

const PLACEHOLDER_NAMES: Record<'gear' | 'profile', Localized> = {
  gear: {
    'zh-CN': '齿轮占位',
    'zh-TW': '齒輪占位',
    'en-US': 'Gear Placeholder',
    'ja-JP': '歯車プレースホルダー',
    'ko-KR': '기어 플레이스홀더',
    'fr-FR': 'Engrenage provisoire',
    'de-DE': 'Zahnrad-Platzhalter',
    'es-ES': 'Engranaje provisional',
    'pt-BR': 'Engrenagem provisória',
    'ru-RU': 'Заглушка шестерни',
    'ar-SA': 'ترس مؤقت',
    'hi-IN': 'गियर प्लेसहोल्डर',
    'id-ID': 'Placeholder roda gigi',
    'vi-VN': 'Bánh răng tạm',
  },
  profile: {
    'zh-CN': '型材占位',
    'zh-TW': '型材占位',
    'en-US': 'Profile Placeholder',
    'ja-JP': 'プロファイルプレースホルダー',
    'ko-KR': '프로파일 플레이스홀더',
    'fr-FR': 'Profilé provisoire',
    'de-DE': 'Profil-Platzhalter',
    'es-ES': 'Perfil provisional',
    'pt-BR': 'Perfil provisório',
    'ru-RU': 'Заглушка профиля',
    'ar-SA': 'مقطع مؤقت',
    'hi-IN': 'प्रोफ़ाइल प्लेसहोल्डर',
    'id-ID': 'Placeholder profil',
    'vi-VN': 'Định hình tạm',
  },
}

const TEMPLATE_SEEDS: Array<{
  key: string
  variant: IndustrialTemplateVariant
  isDefault: boolean
  sortOrder: number
  name: Localized
}> = [
  {
    key: 'industrial.inspection',
    variant: 'inspection',
    isDefault: true,
    sortOrder: 0,
    name: {
      'zh-CN': '单件检视台',
      'zh-TW': '單件檢視台',
      'en-US': 'Single-Part Inspection',
      'ja-JP': '単品検査台',
      'ko-KR': '단일 부품 검사대',
      'fr-FR': "Table d'inspection d'une pièce",
      'de-DE': 'Einzelteil-Prüftisch',
      'es-ES': 'Mesa de inspección de una pieza',
      'pt-BR': 'Mesa de inspeção de peça única',
      'ru-RU': 'Стол инспекции одной детали',
      'ar-SA': 'طاولة فحص قطعة واحدة',
      'hi-IN': 'एकल भाग निरीक्षण टेबल',
      'id-ID': 'Meja inspeksi satu bagian',
      'vi-VN': 'Bàn kiểm tra một chi tiết',
    },
  },
  {
    key: 'industrial.gearbox',
    variant: 'gearbox',
    isDefault: false,
    sortOrder: 1,
    name: {
      'zh-CN': '齿轮箱爆炸（占位）',
      'zh-TW': '齒輪箱爆炸（占位）',
      'en-US': 'Gearbox Exploded (Placeholder)',
      'ja-JP': 'ギアボックス分解（仮）',
      'ko-KR': '기어박스 분해(임시)',
      'fr-FR': 'Boîte de vitesses éclatée (provisoire)',
      'de-DE': 'Getriebe explodiert (Platzhalter)',
      'es-ES': 'Caja de cambios explotada (provisional)',
      'pt-BR': 'Caixa de engrenagens explodida (provisória)',
      'ru-RU': 'Разнесённый редуктор (заглушка)',
      'ar-SA': 'صندوق تروس متفكك (مؤقت)',
      'hi-IN': 'गियरबॉक्स विस्फोटित (प्लेसहोल्डर)',
      'id-ID': 'Gearbox terbuka (placeholder)',
      'vi-VN': 'Hộp số bung (tạm)',
    },
  },
  {
    key: 'industrial.profile',
    variant: 'profile',
    isDefault: false,
    sortOrder: 2,
    name: {
      'zh-CN': '型材框架（占位）',
      'zh-TW': '型材框架（占位）',
      'en-US': 'Profile Frame (Placeholder)',
      'ja-JP': 'プロファイルフレーム（仮）',
      'ko-KR': '프로파일 프레임(임시)',
      'fr-FR': 'Cadre profilé (provisoire)',
      'de-DE': 'Profilrahmen (Platzhalter)',
      'es-ES': 'Marco de perfil (provisional)',
      'pt-BR': 'Quadro de perfil (provisório)',
      'ru-RU': 'Профильная рама (заглушка)',
      'ar-SA': 'إطار مقاطع (مؤقت)',
      'hi-IN': 'प्रोफ़ाइल फ़्रेम (प्लेसहोल्डर)',
      'id-ID': 'Rangka profil (placeholder)',
      'vi-VN': 'Khung định hình (tạm)',
    },
  },
]

function materialParams(partial: Record<string, unknown>): MaterialParams {
  return {
    ...DEFAULT_MATERIAL_PARAMS,
    opacity: 1,
    emissive: '#000000',
    emissiveIntensity: 0,
    map: null,
    normalMap: null,
    roughnessMap: null,
    mapRepeat: [1, 1],
    ...partial,
  } as MaterialParams
}

function fastenerGeometry(sku: FastenerSku): AssetGeometry {
  return {
    kind: 'procedural',
    shape: 'threadedFastener',
    partType: sku.partType,
    headType: sku.headType,
    threadGrade: 'L1',
    params: {
      diameter: sku.diameter,
      pitch: sku.pitch,
      length: sku.length,
      threadLength: sku.threadLength,
      radialSegments: 24,
      segmentsPerTurn: 8,
    },
  }
}

function tagList(sku: FastenerSku): string[] {
  const tags = ['fastener', sku.family, `M${sku.diameter}`, sku.size, sku.standard]
  return Array.from(new Set(tags)).slice(0, 20)
}

function assetKey(sku: FastenerSku): string {
  return `industrial.fasteners.${sku.family}.${sku.size}`
}

function assetName(sku: FastenerSku): Localized {
  const sizeLabel =
    sku.family === 'nut' || sku.family === 'washer'
      ? `M${sku.diameter}`
      : sku.size.replace('m', 'M').replace('x', '×')
  const noun = FAMILY_NAMES[sku.family]
  const result = {} as Localized
  for (const locale of LOCALES) result[locale] = `${noun[locale]} ${sizeLabel}`
  return result
}

async function ensureLanguages(db: Database): Promise<void> {
  // 翻译表以 languages 为外键；空库先补齐 14 种语言，已有语言不覆盖。
  const { SEED_LANGUAGES } = await import('../src/seed')
  for (const language of SEED_LANGUAGES) {
    await db
      .insert(languages)
      .values({ ...language, isEnabled: true })
      .onConflictDoNothing({ target: languages.code })
  }
}

async function ensureMaterials(db: Database): Promise<void> {
  for (const seed of ENGINEERING_MATERIALS) {
    const params = materialParams(seed.params)
    const [inserted] = await db
      .insert(materials)
      .values({
        key: seed.key,
        params: { ...params },
        isSystem: true,
        isActive: true,
      })
      .onConflictDoNothing({ target: materials.key })
      .returning({ id: materials.id })

    let id = inserted?.id
    if (!id) {
      const [existing] = await db
        .select({ id: materials.id })
        .from(materials)
        .where(eq(materials.key, seed.key))
        .limit(1)
      if (!existing) throw new Error(`material ${seed.key} not found after insert`)
      id = existing.id
    }

    for (const locale of LOCALES) {
      await db
        .insert(materialTranslations)
        .values({ materialId: id, locale, name: seed.name[locale], description: null })
        .onConflictDoNothing({
          target: [materialTranslations.materialId, materialTranslations.locale],
        })
    }
  }
}

async function ensureStudios(db: Database): Promise<void> {
  for (const seed of INDUSTRIAL_STUDIOS) {
    const [inserted] = await db
      .insert(environments)
      .values({
        key: seed.key,
        config: seed.config,
        isSystem: true,
        isActive: true,
        sortOrder: seed.sortOrder,
      })
      .onConflictDoNothing({ target: environments.key })
      .returning({ id: environments.id })

    let id = inserted?.id
    if (!id) {
      const [existing] = await db
        .select({ id: environments.id })
        .from(environments)
        .where(eq(environments.key, seed.key))
        .limit(1)
      if (!existing) throw new Error(`environment ${seed.key} not found after insert`)
      id = existing.id
    }

    for (const locale of LOCALES) {
      await db
        .insert(environmentTranslations)
        .values({ environmentId: id, locale, name: seed.name[locale], description: null })
        .onConflictDoNothing({
          target: [environmentTranslations.environmentId, environmentTranslations.locale],
        })
    }
  }
}

async function updateIndustrialWhitelist(db: Database): Promise<string> {
  const [industrial] = await db
    .select({ id: projectTypes.id, config: projectTypes.config })
    .from(projectTypes)
    .where(eq(projectTypes.code, 'industrial'))
    .limit(1)
  if (!industrial) throw new Error('industrial project type not found')

  const config = industrial.config as Record<string, unknown>
  await db
    .update(projectTypes)
    .set({
      config: {
        ...config,
        materialKeys: INDUSTRIAL_MATERIAL_KEYS,
        environmentKeys: INDUSTRIAL_ENVIRONMENT_KEYS,
      },
      updatedAt: new Date(),
    })
    .where(eq(projectTypes.id, industrial.id))

  return industrial.id
}

function placeholderGearGeometry(): AssetGeometry {
  const nodes: Array<Record<string, unknown>> = [
    {
      id: 'gear_root',
      name: '齿轮占位',
      parentId: null,
      type: 'group',
      transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    },
    {
      id: 'gear_hub',
      name: '轮毂',
      parentId: 'gear_root',
      type: 'mesh',
      transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      geometry: {
        kind: 'primitive',
        shape: 'cylinder',
        params: { radiusTop: 0.035, radiusBottom: 0.035, height: 0.016, radialSegments: 32 },
      },
    },
  ]
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2
    nodes.push({
      id: `gear_tooth${String(index).padStart(2, '0')}`,
      name: `齿 ${index + 1}`,
      parentId: 'gear_root',
      type: 'mesh',
      transform: {
        position: [Math.cos(angle) * 0.038, 0, Math.sin(angle) * 0.038],
        rotation: [0, Math.sin(-angle / 2), 0, Math.cos(-angle / 2)],
        scale: [1, 1, 1],
      },
      geometry: {
        kind: 'primitive',
        shape: 'box',
        params: { width: 0.012, height: 0.016, depth: 0.008 },
      },
    })
  }
  return { kind: 'composite', nodes } as unknown as AssetGeometry
}

function placeholderProfileGeometry(): AssetGeometry {
  return {
    kind: 'composite',
    nodes: [
      {
        id: 'profile_root',
        name: '型材占位',
        parentId: null,
        type: 'group',
        transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      },
      {
        id: 'profile_body',
        name: '型材段',
        parentId: 'profile_root',
        type: 'mesh',
        transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        geometry: {
          kind: 'primitive',
          shape: 'box',
          params: { width: 0.02, height: 0.3, depth: 0.02 },
        },
      },
    ],
  } as unknown as AssetGeometry
}

async function ensureAssets(db: Database, industrialId: string): Promise<void> {
  const baseMaterials = await db
    .select({ id: materials.id, key: materials.key, params: materials.params })
    .from(materials)
  const materialById = new Map(
    baseMaterials.map((row) => [
      row.key ?? '',
      { id: row.id, params: materialParams(row.params as Record<string, unknown>) },
    ]),
  )

  const entries: Array<{
    key: string
    category: string
    geometry: AssetGeometry
    familyKey: string | null
    variantParams: Record<string, unknown>
    tags: string[]
    materialKey: string
    sortOrder: number
    name: Localized
    placeholder?: boolean
  }> = SKUS.map((sku, index) => ({
    key: assetKey(sku),
    category: 'fasteners',
    geometry: fastenerGeometry(sku),
    familyKey: `industrial.fasteners.${sku.family}`,
    variantParams: {
      partType: sku.partType,
      headType: sku.headType,
      threadGrade: 'L1',
      diameter: sku.diameter,
      pitch: sku.pitch,
      length: sku.length,
      standard: sku.standard,
    },
    tags: tagList(sku),
    materialKey: sku.materialKey,
    sortOrder: index + 1,
    name: assetName(sku),
  }))

  entries.push(
    {
      key: 'industrial.placeholders.gear',
      category: 'gears',
      geometry: placeholderGearGeometry(),
      familyKey: 'industrial.placeholders',
      variantParams: { placeholder: true, replacedIn: 'B3' },
      tags: ['placeholder', 'gear'],
      materialKey: 'metal.castIron',
      sortOrder: 101,
      name: PLACEHOLDER_NAMES.gear,
      placeholder: true,
    },
    {
      key: 'industrial.placeholders.profile',
      category: 'profiles',
      geometry: placeholderProfileGeometry(),
      familyKey: 'industrial.placeholders',
      variantParams: { placeholder: true, replacedIn: 'B3' },
      tags: ['placeholder', 'profile'],
      materialKey: 'metal.anodized',
      sortOrder: 102,
      name: PLACEHOLDER_NAMES.profile,
      placeholder: true,
    },
  )

  for (const entry of entries) {
    const material = materialById.get(entry.materialKey)
    if (!material) throw new Error(`asset material ${entry.materialKey} not found`)
    const meta = computeAssetMetrics(entry.geometry, material.params)

    const [inserted] = await db
      .insert(assetPresets)
      .values({
        key: entry.key,
        projectTypeId: industrialId,
        category: entry.category,
        kind: entry.geometry.kind,
        geometry: entry.geometry as unknown as Record<string, unknown>,
        materialId: material.id,
        thumbnailUrl: null,
        triangleCount: meta.metrics.triangles,
        familyKey: entry.familyKey,
        variantParams: entry.variantParams,
        tags: entry.tags,
        isSystem: true,
        isActive: true,
        sortOrder: entry.sortOrder,
        source: 'system',
        reviewStatus: 'approved',
        bbox: meta.bbox,
        anchors: meta.anchors,
        metrics: meta.metrics,
      })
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

    for (const locale of LOCALES) {
      await db
        .insert(assetPresetTranslations)
        .values({ assetPresetId: id, locale, name: entry.name[locale], description: null })
        .onConflictDoNothing({
          target: [assetPresetTranslations.assetPresetId, assetPresetTranslations.locale],
        })
    }

    // 几何公式修订后重跑 seed 需要刷新派生指标；缩略图/上下架等人工字段不动。
    await db
      .update(assetPresets)
      .set({
        geometry: entry.geometry as unknown as Record<string, unknown>,
        materialId: material.id,
        triangleCount: meta.metrics.triangles,
        familyKey: entry.familyKey,
        variantParams: entry.variantParams,
        tags: entry.tags,
        bbox: meta.bbox,
        anchors: meta.anchors,
        metrics: meta.metrics,
      })
      .where(eq(assetPresets.id, id))
  }
}

async function ensureTemplates(db: Database, industrialId: string): Promise<void> {
  for (const seed of TEMPLATE_SEEDS) {
    const scene = createIndustrialTemplateScene(seed.variant)
    const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION, {
      maxNodes: 500,
      maxShadowLights: 8,
    })
    if (composed.success === false) {
      throw new Error(
        `industrial template ${seed.key} invalid: ${composed.issues[0]?.message ?? 'unknown'}`,
      )
    }

    const [inserted] = await db
      .insert(sceneTemplates)
      .values({
        key: seed.key,
        projectTypeId: industrialId,
        scene: composed.data as unknown as Record<string, unknown>,
        schemaVersion: 3,
        thumbnailUrl: null,
        isDefault: seed.isDefault,
        isActive: true,
        sortOrder: seed.sortOrder,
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
      if (!existing) throw new Error(`template ${seed.key} not found after insert`)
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

export async function seedB2Content(db: Database): Promise<void> {
  await ensureLanguages(db)
  await ensureMaterials(db)
  await ensureStudios(db)
  const industrialId = await updateIndustrialWhitelist(db)
  await ensureAssets(db, industrialId)
  await ensureTemplates(db, industrialId)
}

async function main() {
  const { db, pool } = createDatabase(readDatabaseUrl())
  try {
    await seedB2Content(db)
    console.log('B2 内容准备完成：6 材质 + 3 环境、24 紧固件 + 2 占位、3 套工业模板（幂等）。')
  } finally {
    await pool.end()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main()
}
