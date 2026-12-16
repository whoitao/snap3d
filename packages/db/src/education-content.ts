import type { AssetGeometry, CompositeNode, MaterialParams } from '@snap3d/shared'

import {
  B3_LOCALES,
  composite,
  meshBox,
  meshCylinder,
  rotationZ,
  type Localized,
} from './b3-shared'

/**
 * 教育教学内容清单（项目类型 + 模板 + 材质 + 基础素材）
 * ==================================================
 *
 * 与 B3 清单分开维护，避免改动既有项目类型/模板/素材；seed 脚本只插入
 * `education` 相关行，按唯一键幂等 upsert。
 *
 * 约定：
 * - 项目类型单位 cm、显示单位 cm、网格 0.1；场景内部仍按米存储，
 *   `exportDefaults.unitScale = 0.01` 负责厘米换算；
 * - 素材几何统一按米录入，与 B3 家电/空间素材一致；
 * - 素材不内嵌材质，沿用素材级 materialKey，保持清单紧凑。
 */

/** 按 B3_LOCALES 顺序写 14 种语言，避免漏语言或顺序错位。 */
function L(
  zhCN: string,
  zhTW: string,
  enUS: string,
  jaJP: string,
  koKR: string,
  frFR: string,
  deDE: string,
  esES: string,
  ptBR: string,
  ruRU: string,
  arSA: string,
  hiIN: string,
  idID: string,
  viVN: string,
): Localized {
  return {
    'zh-CN': zhCN,
    'zh-TW': zhTW,
    'en-US': enUS,
    'ja-JP': jaJP,
    'ko-KR': koKR,
    'fr-FR': frFR,
    'de-DE': deDE,
    'es-ES': esES,
    'pt-BR': ptBR,
    'ru-RU': ruRU,
    'ar-SA': arSA,
    'hi-IN': hiIN,
    'id-ID': idID,
    'vi-VN': viVN,
  }
}

/** 教学术语表：材质、素材、模板共用同一套译名，保证前后一致。 */
const TERMS = {
  nucleus: L(
    '原子核',
    '原子核',
    'Nucleus',
    '原子核',
    '원자핵',
    'Noyau',
    'Atomkern',
    'Núcleo',
    'Núcleo',
    'Ядро',
    'النواة',
    'नाभिक',
    'Inti atom',
    'Hạt nhân',
  ),
  shell: L(
    '电子层',
    '電子層',
    'Electron shell',
    '電子殻',
    '전자 껍질',
    'Couche électronique',
    'Elektronenschale',
    'Capa electrónica',
    'Camada eletrônica',
    'Электронная оболочка',
    'غلاف إلكتروني',
    'इलेक्ट्रॉन कोश',
    'Kulit elektron',
    'Lớp electron',
  ),
  electron: L(
    '电子',
    '電子',
    'Electron',
    '電子',
    '전자',
    'Électron',
    'Elektron',
    'Electrón',
    'Elétron',
    'Электрон',
    'إلكترون',
    'इलेक्ट्रॉन',
    'Elektron',
    'Electron',
  ),
  proton: L(
    '质子',
    '質子',
    'Proton',
    '陽子',
    '양성자',
    'Proton',
    'Proton',
    'Protón',
    'Próton',
    'Протон',
    'بروتون',
    'प्रोटॉन',
    'Proton',
    'Proton',
  ),
  neutron: L(
    '中子',
    '中子',
    'Neutron',
    '中性子',
    '중성자',
    'Neutron',
    'Neutron',
    'Neutrón',
    'Nêutron',
    'Нейтрон',
    'نيوترون',
    'न्यूट्रॉन',
    'Neutron',
    'Neutron',
  ),
  battery: L(
    '电池',
    '電池',
    'Battery',
    '電池',
    '전지',
    'Pile',
    'Batterie',
    'Pila',
    'Pilha',
    'Батарейка',
    'بطارية',
    'बैटरी',
    'Baterai',
    'Pin',
  ),
  bulb: L(
    '灯泡',
    '燈泡',
    'Light bulb',
    '電球',
    '전구',
    'Ampoule',
    'Glühlampe',
    'Bombilla',
    'Lâmpada',
    'Лампочка',
    'مصباح',
    'बल्ब',
    'Bola lampu',
    'Bóng đèn',
  ),
  switch: L(
    '开关',
    '開關',
    'Switch',
    'スイッチ',
    '스위치',
    'Interrupteur',
    'Schalter',
    'Interruptor',
    'Interruptor',
    'Выключатель',
    'مفتاح',
    'स्विच',
    'Sakelar',
    'Công tắc',
  ),
  wire: L(
    '导线',
    '導線',
    'Wire',
    '導線',
    '도선',
    'Fil conducteur',
    'Leiterdraht',
    'Cable',
    'Fio condutor',
    'Провод',
    'سلك',
    'तार',
    'Kawat',
    'Dây dẫn',
  ),
  board: L(
    '实验底板',
    '實驗底板',
    'Lab board',
    '実験ボード',
    '실험 보드',
    "Plaque d'expérience",
    'Experimentierplatte',
    'Placa de laboratorio',
    'Placa de laboratório',
    'Плата для опытов',
    'لوح تجارب',
    'प्रयोग बोर्ड',
    'Papan percobaan',
    'Bảng thí nghiệm',
  ),
  earth: L(
    '地球',
    '地球',
    'Earth',
    '地球',
    '지구',
    'Terre',
    'Erde',
    'Tierra',
    'Terra',
    'Земля',
    'الأرض',
    'पृथ्वी',
    'Bumi',
    'Trái Đất',
  ),
  land: L(
    '陆地',
    '陸地',
    'Land',
    '陸地',
    '육지',
    'Terre ferme',
    'Landmasse',
    'Tierra firme',
    'Terra firme',
    'Суша',
    'يابسة',
    'भूमि',
    'Daratan',
    'Đất liền',
  ),
  axis: L(
    '地轴',
    '地軸',
    'Polar axis',
    '地軸',
    '자전축',
    'Axe polaire',
    'Erdachse',
    'Eje polar',
    'Eixo polar',
    'Ось вращения',
    'محور قطبي',
    'ध्रुवीय अक्ष',
    'Sumbu rotasi',
    'Trục quay',
  ),
  equator: L(
    '赤道',
    '赤道',
    'Equator',
    '赤道',
    '적도',
    'Équateur',
    'Äquator',
    'Ecuador',
    'Equador',
    'Экватор',
    'خط الاستواء',
    'भूमध्य रेखा',
    'Khatulistiwa',
    'Xích đạo',
  ),
  dnaBackbone: L(
    '螺旋骨架',
    '螺旋骨架',
    'Helix backbone',
    'らせん骨格',
    '나선 골격',
    'Squelette hélicoïdal',
    'Helixgerüst',
    'Esqueleto helicoidal',
    'Esqueleto helicoidal',
    'Каркас спирали',
    'هيكل حلزوني',
    'कुंडलित ढाँचा',
    'Rangka heliks',
    'Khung xoắn',
  ),
  baseA: L(
    '碱基 A',
    '鹼基 A',
    'Base A',
    '塩基 A',
    '염기 A',
    'Base A',
    'Base A',
    'Base A',
    'Base A',
    'Основание A',
    'قاعدة A',
    'क्षारक A',
    'Basa A',
    'Bazơ A',
  ),
  baseT: L(
    '碱基 T',
    '鹼基 T',
    'Base T',
    '塩基 T',
    '염기 T',
    'Base T',
    'Base T',
    'Base T',
    'Base T',
    'Основание T',
    'قاعدة T',
    'क्षारक T',
    'Basa T',
    'Bazơ T',
  ),
  baseG: L(
    '碱基 G',
    '鹼基 G',
    'Base G',
    '塩基 G',
    '염기 G',
    'Base G',
    'Base G',
    'Base G',
    'Base G',
    'Основание G',
    'قاعدة G',
    'क्षारक G',
    'Basa G',
    'Bazơ G',
  ),
  baseC: L(
    '碱基 C',
    '鹼基 C',
    'Base C',
    '塩基 C',
    '염기 C',
    'Base C',
    'Base C',
    'Base C',
    'Base C',
    'Основание C',
    'قاعدة C',
    'क्षारक C',
    'Basa C',
    'Bazơ C',
  ),
  basePair: L(
    '碱基对',
    '鹼基對',
    'Base pair',
    '塩基対',
    '염기쌍',
    'Paire de bases',
    'Basenpaar',
    'Par de bases',
    'Par de bases',
    'Пара оснований',
    'زوج قاعدي',
    'क्षारक युग्म',
    'Pasangan basa',
    'Cặp bazơ',
  ),
  helixSegment: L(
    '螺旋段',
    '螺旋段',
    'Helix segment',
    'らせん区間',
    '나선 구간',
    "Segment d'hélice",
    'Helixabschnitt',
    'Segmento de hélice',
    'Segmento de hélice',
    'Участок спирали',
    'مقطع حلزوني',
    'कुंडलित खंड',
    'Segmen heliks',
    'Đoạn xoắn',
  ),
  point: L(
    '点',
    '點',
    'Point',
    '点',
    '점',
    'Point',
    'Punkt',
    'Punto',
    'Ponto',
    'Точка',
    'نقطة',
    'बिंदु',
    'Titik',
    'Điểm',
  ),
  segment: L(
    '线段',
    '線段',
    'Segment',
    '線分',
    '선분',
    'Segment',
    'Strecke',
    'Segmento',
    'Segmento',
    'Отрезок',
    'قطعة مستقيمة',
    'रेखाखंड',
    'Ruas garis',
    'Đoạn thẳng',
  ),
  circle: L(
    '圆',
    '圓',
    'Circle',
    '円',
    '원',
    'Cercle',
    'Kreis',
    'Círculo',
    'Círculo',
    'Окружность',
    'دائرة',
    'वृत्त',
    'Lingkaran',
    'Đường tròn',
  ),
} as const

// —— 项目类型 ——

export const EDUCATION_PROJECT_TYPE_CODE = 'education'

export const EDUCATION_PROJECT_TYPE_NAME: Localized = L(
  '教育教学',
  '教育教學',
  'Education',
  '教育・授業',
  '교육',
  'Éducation',
  'Bildung',
  'Educación',
  'Educação',
  'Образование',
  'التعليم',
  'शिक्षा',
  'Pendidikan',
  'Giáo dục',
)

export const EDUCATION_PROJECT_TYPE_DESCRIPTION: Localized = L(
  '化学、数学、物理、地理与生物课堂的基础教学模型。',
  '化學、數學、物理、地理與生物課堂的基礎教學模型。',
  'Basic teaching models for chemistry, math, physics, geography and biology classes.',
  '化学・数学・物理・地理・生物の授業向け基礎モデル。',
  '화학·수학·물리·지리·생물 수업을 위한 기본 모델.',
  'Modèles pédagogiques de base pour la chimie, les mathématiques, la physique, la géographie et la biologie.',
  'Grundlegende Lehrmodelle für Chemie, Mathematik, Physik, Geografie und Biologie.',
  'Modelos didácticos básicos para clases de química, matemáticas, física, geografía y biología.',
  'Modelos didáticos básicos para aulas de química, matemática, física, geografia e biologia.',
  'Базовые учебные модели для уроков химии, математики, физики, географии и биологии.',
  'نماذج تعليمية أساسية لدروس الكيمياء والرياضيات والفيزياء والجغرافيا والأحياء.',
  'रसायन, गणित, भौतिकी, भूगोल और जीव विज्ञान कक्षाओं के लिए बुनियादी मॉडल।',
  'Model pengajaran dasar untuk pelajaran kimia, matematika, fisika, geografi, dan biologi.',
  'Mô hình giảng dạy cơ bản cho tiết học hóa, toán, lý, địa lý và sinh học.',
)

/** 材质 key：教育配色，供素材与模板共用。 */
export const EDUCATION_MATERIAL_KEYS = [
  'edu.proton',
  'edu.neutron',
  'edu.electron',
  'edu.orbit',
  'edu.battery.shell',
  'edu.bulb.glass',
  'edu.wire.copper',
  'edu.switch.body',
  'edu.board.green',
  'edu.earth.surface',
  'edu.earth.land',
  'edu.earth.axis',
  'edu.earth.equator',
  'edu.dna.backbone',
  'edu.dna.base.a',
  'edu.dna.base.t',
  'edu.dna.base.g',
  'edu.dna.base.c',
  'edu.math.point',
  'edu.math.line',
  'edu.math.circle',
] as const

/** 素材分类：按学科分组，与模板场景一一对应。 */
export const EDUCATION_CATEGORIES = [
  {
    key: 'chemistry',
    name: TERMS.nucleus['zh-CN'],
    nameI18n: L(
      '化学',
      '化學',
      'Chemistry',
      '化学',
      '화학',
      'Chimie',
      'Chemie',
      'Química',
      'Química',
      'Химия',
      'الكيمياء',
      'रसायन विज्ञान',
      'Kimia',
      'Hóa học',
    ),
  },
  {
    key: 'physics',
    name: TERMS.battery['zh-CN'],
    nameI18n: L(
      '物理',
      '物理',
      'Physics',
      '物理',
      '물리',
      'Physique',
      'Physik',
      'Física',
      'Física',
      'Физика',
      'الفيزياء',
      'भौतिकी',
      'Fisika',
      'Vật lý',
    ),
  },
  {
    key: 'geography',
    name: TERMS.earth['zh-CN'],
    nameI18n: L(
      '地理',
      '地理',
      'Geography',
      '地理',
      '지리',
      'Géographie',
      'Geografie',
      'Geografía',
      'Geografia',
      'География',
      'الجغرافيا',
      'भूगोल',
      'Geografi',
      'Địa lý',
    ),
  },
  {
    key: 'math',
    name: TERMS.circle['zh-CN'],
    nameI18n: L(
      '数学',
      '數學',
      'Mathematics',
      '数学',
      '수학',
      'Mathématiques',
      'Mathematik',
      'Matemáticas',
      'Matemática',
      'Математика',
      'الرياضيات',
      'गणित',
      'Matematika',
      'Toán học',
    ),
  },
  {
    key: 'biology',
    name: TERMS.helixSegment['zh-CN'],
    nameI18n: L(
      '生物',
      '生物',
      'Biology',
      '生物',
      '생물',
      'Biologie',
      'Biologie',
      'Biología',
      'Biologia',
      'Биология',
      'الأحياء',
      'जीव विज्ञान',
      'Biologi',
      'Sinh học',
    ),
  },
] as const

export const EDUCATION_PROJECT_TYPE = {
  code: EDUCATION_PROJECT_TYPE_CODE,
  name: EDUCATION_PROJECT_TYPE_NAME['zh-CN'],
  description: EDUCATION_PROJECT_TYPE_DESCRIPTION['zh-CN'],
  unit: 'cm',
  displayUnit: 'cm',
  gridSize: 0.1,
  sortOrder: 4,
  coverUrl: '/content/education/cover-education.png',
  config: {
    assetCategories: EDUCATION_CATEGORIES.map((category) => ({
      key: category.key,
      name: category.nameI18n['zh-CN'],
      translations: category.nameI18n,
    })),
    materialKeys: [...EDUCATION_MATERIAL_KEYS],
    environmentKeys: ['studio.soft', 'studio.highKey', 'studio.dark', 'outdoor.daylight'],
    defaultCamera: { position: [1.5, 1.35, 1.9], target: [0, 0.62, 0], fov: 38 },
    exportDefaults: { format: 'glb', includeLights: true, includeCameras: true, unitScale: 0.01 },
    sceneLimits: { maxNodes: 400, maxTriangles: 200000, maxShadowLights: 6 },
  },
  /** 教学起点是 v3 模板；default_scene 只保留空结构，避免写入 v3 动画。 */
  defaultScene: { schemaVersion: 1, nodes: [] },
} as const

// —— 模板 ——

export type EducationTemplateSeedKind = 'atom' | 'apollonius' | 'circuit' | 'earth' | 'dna'

export interface EducationTemplateSeed {
  key: string
  kind: EducationTemplateSeedKind
  isDefault: boolean
  sortOrder: number
  name: Localized
  description: Localized
  thumbnailUrl: string
}

export const EDUCATION_TEMPLATE_SEEDS: EducationTemplateSeed[] = [
  {
    key: 'education.earth',
    kind: 'earth',
    isDefault: true,
    sortOrder: 0,
    name: L(
      '地球自转',
      '地球自轉',
      'Earth Rotation',
      '地球の自転',
      '지구 자전',
      'Rotation de la Terre',
      'Erdrotation',
      'Rotación de la Tierra',
      'Rotação da Terra',
      'Вращение Земли',
      'دوران الأرض',
      'पृथ्वी का घूर्णन',
      'Rotasi Bumi',
      'Trái Đất tự quay',
    ),
    description: L(
      '带地轴倾角与赤道的球体，12 秒循环演示自转方向。',
      '帶地軸傾角與赤道的球體，12 秒循環演示自轉方向。',
      'A globe with axial tilt and equator, looping a 12-second rotation.',
      '地軸の傾きと赤道を備えた球体で、12 秒の自転をループ再生します。',
      '지축 기울기와 적도를 갖춘 구체로 12초 자전을 반복합니다.',
      "Un globe avec inclinaison de l'axe et équateur, rotation en boucle de 12 secondes.",
      'Eine Erdkugel mit Achsneigung und Äquator, 12-Sekunden-Rotation als Schleife.',
      'Un globo con inclinación axial y ecuador que repite una rotación de 12 segundos.',
      'Um globo com inclinação do eixo e equador, repetindo uma rotação de 12 segundos.',
      'Глобус с наклоном оси и экватором, цикл вращения 12 секунд.',
      'كرة أرضية بميل محوري وخط استواء مع دوران متكرر مدته 12 ثانية.',
      'अक्षीय झुकाव और भूमध्य रेखा वाला ग्लोब, 12 सेकंड का घूर्णन।',
      'Bola bumi dengan kemiringan sumbu dan khatulistiwa, rotasi 12 detik berulang.',
      'Quả địa cầu có độ nghiêng trục và xích đạo, tự quay lặp 12 giây.',
    ),
    thumbnailUrl: '/content/education/template-earth.png',
  },
  {
    key: 'education.atom',
    kind: 'atom',
    isDefault: false,
    sortOrder: 1,
    name: L(
      '原子结构',
      '原子結構',
      'Atomic Structure',
      '原子構造',
      '원자 구조',
      'Structure atomique',
      'Atomaufbau',
      'Estructura atómica',
      'Estrutura atômica',
      'Строение атома',
      'التركيب الذري',
      'परमाणु संरचना',
      'Struktur atom',
      'Cấu trúc nguyên tử',
    ),
    description: L(
      '原子核、三层电子层与沿轨道公转的电子。',
      '原子核、三層電子層與沿軌道公轉的電子。',
      'A nucleus, three electron shells and electrons orbiting along them.',
      '原子核と 3 つの電子殻、その上を公転する電子。',
      '원자핵과 세 개의 전자 껍질, 그 궤도를 도는 전자.',
      'Un noyau, trois couches électroniques et des électrons en orbite.',
      'Ein Atomkern, drei Elektronenschalen und umlaufende Elektronen.',
      'Un núcleo, tres capas electrónicas y electrones en órbita.',
      'Um núcleo, três camadas eletrônicas e elétrons em órbita.',
      'Ядро, три электронные оболочки и электроны на орбитах.',
      'نواة وثلاثة أغلفة إلكترونية وإلكترونات تدور عليها.',
      'नाभिक, तीन इलेक्ट्रॉन कोश और उन पर घूमते इलेक्ट्रॉन।',
      'Inti atom, tiga kulit elektron, dan elektron yang mengorbit.',
      'Hạt nhân, ba lớp electron và các electron chuyển động trên quỹ đạo.',
    ),
    thumbnailUrl: '/content/education/template-atom.png',
  },
  {
    key: 'education.apollonius',
    kind: 'apollonius',
    isDefault: false,
    sortOrder: 2,
    name: L(
      '阿氏圆',
      '阿波羅尼斯圓',
      'Circle of Apollonius',
      'アポロニウスの円',
      '아폴로니우스의 원',
      "Cercle d'Apollonius",
      'Apollonius-Kreis',
      'Círculo de Apolonio',
      'Círculo de Apolônio',
      'Окружность Аполлония',
      'دائرة أبولونيوس',
      'अपोलोनियस वृत्त',
      'Lingkaran Apollonius',
      'Đường tròn Apollonius',
    ),
    description: L(
      '两个定点与 2:1 距离比的轨迹圆，附两条样本辅助线。',
      '兩個定點與 2:1 距離比的軌跡圓，附兩條樣本輔助線。',
      'A locus circle for a 2:1 distance ratio, with two sample construction lines.',
      '2:1 の距離比による軌跡円と、2 本の作図補助線。',
      '2:1 거리비의 자취 원과 두 개의 보조선.',
      'Un cercle lieu géométrique pour un rapport 2:1, avec deux lignes de construction.',
      'Ein Ortskreis für das Abstandsverhältnis 2:1 mit zwei Hilfslinien.',
      'Un círculo lugar geométrico para una razón 2:1, con dos líneas auxiliares.',
      'Um círculo lugar geométrico para razão 2:1, com duas linhas auxiliares.',
      'Окружность геометрического места для отношения 2:1 с двумя вспомогательными линиями.',
      'دائرة محل هندسي لنسبة مسافة 2:1 مع خطي إنشاء.',
      '2:1 दूरी अनुपात का बिंदुपथ वृत्त, दो सहायक रेखाओं के साथ।',
      'Lingkaran tempat kedudukan rasio jarak 2:1 dengan dua garis bantu.',
      'Đường tròn quỹ tích tỉ lệ khoảng cách 2:1 kèm hai đường phụ.',
    ),
    thumbnailUrl: '/content/education/template-apollonius.png',
  },
  {
    key: 'education.circuit',
    kind: 'circuit',
    isDefault: false,
    sortOrder: 3,
    name: L(
      '简单电路',
      '簡單電路',
      'Simple Circuit',
      '簡単な回路',
      '간단한 회로',
      'Circuit simple',
      'Einfacher Stromkreis',
      'Circuito simple',
      'Circuito simples',
      'Простая цепь',
      'دائرة كهربائية بسيطة',
      'सरल परिपथ',
      'Rangkaian sederhana',
      'Mạch điện đơn giản',
    ),
    description: L(
      '电池、灯泡、开关与导线组成的串联回路。',
      '電池、燈泡、開關與導線組成的串聯迴路。',
      'A series loop with battery, light bulb, switch and wires.',
      '電池・電球・スイッチ・導線で構成した直列回路。',
      '전지, 전구, 스위치, 도선으로 구성한 직렬 회로.',
      'Un circuit en série avec pile, ampoule, interrupteur et fils.',
      'Ein Reihenkreis aus Batterie, Glühlampe, Schalter und Drähten.',
      'Un circuito en serie con pila, bombilla, interruptor y cables.',
      'Um circuito em série com pilha, lâmpada, interruptor e fios.',
      'Последовательная цепь из батарейки, лампочки, выключателя и проводов.',
      'دائرة على التوالي من بطارية ومصباح ومفتاح وأسلاك.',
      'बैटरी, बल्ब, स्विच और तारों वाला श्रेणी परिपथ।',
      'Rangkaian seri dengan baterai, bola lampu, sakelar, dan kawat.',
      'Mạch nối tiếp gồm pin, bóng đèn, công tắc và dây dẫn.',
    ),
    thumbnailUrl: '/content/education/template-circuit.png',
  },
  {
    key: 'education.dna',
    kind: 'dna',
    isDefault: false,
    sortOrder: 4,
    name: L(
      'DNA 双螺旋',
      'DNA 雙螺旋',
      'DNA Double Helix',
      'DNA 二重らせん',
      'DNA 이중 나선',
      "Double hélice d'ADN",
      'DNA-Doppelhelix',
      'Doble hélice de ADN',
      'Dupla hélice de DNA',
      'Двойная спираль ДНК',
      'الحلزون المزدوج للحمض النووي',
      'डीएनए द्विसर्पिल',
      'Heliks ganda DNA',
      'Chuỗi xoắn kép DNA',
    ),
    description: L(
      '两条骨架与四色碱基对组成的双螺旋，12 秒整体旋转。',
      '兩條骨架與四色鹼基對組成的雙螺旋，12 秒整體旋轉。',
      'Two backbones with four-colour base pairs, rotating as a whole every 12 seconds.',
      '2 本の骨格と 4 色の塩基対による二重らせん。12 秒で全体が回転します。',
      '두 개의 골격과 네 가지 색 염기쌍으로 된 이중 나선이 12초마다 회전합니다.',
      'Deux squelettes et des paires de bases de quatre couleurs, rotation globale en 12 secondes.',
      'Zwei Gerüste mit vierfarbigen Basenpaaren, alle 12 Sekunden eine volle Drehung.',
      'Dos esqueletos y pares de bases de cuatro colores, con rotación completa cada 12 segundos.',
      'Dois esqueletos e pares de bases de quatro cores, com rotação completa a cada 12 segundos.',
      'Два каркаса и четырёхцветные пары оснований, полный оборот за 12 секунд.',
      'هيكلان وأزواج قواعد بأربعة ألوان، مع دوران كامل كل 12 ثانية.',
      'दो ढाँचे और चार रंगों के क्षारक युग्म, हर 12 सेकंड में पूर्ण घूर्णन।',
      'Dua rangka dan pasangan basa empat warna, berputar penuh tiap 12 detik.',
      'Hai khung và các cặp bazơ bốn màu, quay trọn vòng mỗi 12 giây.',
    ),
    thumbnailUrl: '/content/education/template-dna.png',
  },
]

// —— 材质 ——

export interface EducationMaterialSeed {
  key: string
  name: Localized
  params: MaterialParams
}

/** 只写与默认值不同的参数，seed 时与 DEFAULT_MATERIAL_PARAMS 合并。 */
const MATERIAL_DEFAULTS: MaterialParams = {
  baseColor: '#c9ced6',
  metalness: 0.1,
  roughness: 0.6,
  opacity: 1,
  emissive: '#000000',
  emissiveIntensity: 0,
  map: null,
  normalMap: null,
  roughnessMap: null,
  aoMap: null,
  metalnessMap: null,
  emissiveMap: null,
  alphaMap: null,
  mapRepeat: [1, 1],
  normalScale: [1, 1],
  flatShading: false,
  side: 'double',
  alphaTest: 0,
}

function materialParams(overrides: Partial<MaterialParams>): MaterialParams {
  return { ...MATERIAL_DEFAULTS, ...overrides }
}

export const EDUCATION_MATERIAL_SEEDS: EducationMaterialSeed[] = [
  {
    key: 'edu.proton',
    name: TERMS.proton,
    params: materialParams({ baseColor: '#e2574c', roughness: 0.42 }),
  },
  {
    key: 'edu.neutron',
    name: TERMS.neutron,
    params: materialParams({ baseColor: '#9aa5b1', roughness: 0.5 }),
  },
  {
    key: 'edu.electron',
    name: TERMS.electron,
    params: materialParams({
      baseColor: '#42a5f5',
      roughness: 0.28,
      emissive: '#1565c0',
      emissiveIntensity: 0.35,
    }),
  },
  {
    key: 'edu.orbit',
    name: TERMS.shell,
    params: materialParams({
      baseColor: '#90caf9',
      roughness: 0.4,
      opacity: 0.55,
      emissive: '#64b5f6',
      emissiveIntensity: 0.2,
    }),
  },
  {
    key: 'edu.battery.shell',
    name: TERMS.battery,
    params: materialParams({ baseColor: '#f9a825', roughness: 0.45 }),
  },
  {
    key: 'edu.bulb.glass',
    name: TERMS.bulb,
    params: materialParams({
      baseColor: '#fff6cc',
      roughness: 0.18,
      emissive: '#ffd95e',
      emissiveIntensity: 1.6,
    }),
  },
  {
    key: 'edu.wire.copper',
    name: TERMS.wire,
    params: materialParams({ baseColor: '#b87333', metalness: 0.8, roughness: 0.35 }),
  },
  {
    key: 'edu.switch.body',
    name: TERMS.switch,
    params: materialParams({ baseColor: '#546e7a', roughness: 0.5 }),
  },
  {
    key: 'edu.board.green',
    name: TERMS.board,
    params: materialParams({ baseColor: '#2e7d32', roughness: 0.8 }),
  },
  {
    key: 'edu.earth.surface',
    name: TERMS.earth,
    params: materialParams({ baseColor: '#1e88e5', roughness: 0.55 }),
  },
  {
    key: 'edu.earth.land',
    name: TERMS.land,
    params: materialParams({ baseColor: '#43a047', roughness: 0.7 }),
  },
  {
    key: 'edu.earth.axis',
    name: TERMS.axis,
    params: materialParams({ baseColor: '#eceff1', metalness: 0.3, roughness: 0.4 }),
  },
  {
    key: 'edu.earth.equator',
    name: TERMS.equator,
    params: materialParams({
      baseColor: '#ef5350',
      roughness: 0.4,
      emissive: '#c62828',
      emissiveIntensity: 0.25,
    }),
  },
  {
    key: 'edu.dna.backbone',
    name: TERMS.dnaBackbone,
    params: materialParams({ baseColor: '#8e24aa', roughness: 0.4 }),
  },
  {
    key: 'edu.dna.base.a',
    name: TERMS.baseA,
    params: materialParams({ baseColor: '#ef5350', roughness: 0.45 }),
  },
  {
    key: 'edu.dna.base.t',
    name: TERMS.baseT,
    params: materialParams({ baseColor: '#ffb300', roughness: 0.45 }),
  },
  {
    key: 'edu.dna.base.g',
    name: TERMS.baseG,
    params: materialParams({ baseColor: '#26a69a', roughness: 0.45 }),
  },
  {
    key: 'edu.dna.base.c',
    name: TERMS.baseC,
    params: materialParams({ baseColor: '#42a5f5', roughness: 0.45 }),
  },
  {
    key: 'edu.math.point',
    name: TERMS.point,
    params: materialParams({ baseColor: '#e53935', roughness: 0.4 }),
  },
  {
    key: 'edu.math.line',
    name: TERMS.segment,
    params: materialParams({ baseColor: '#1e88e5', roughness: 0.5 }),
  },
  {
    key: 'edu.math.circle',
    name: TERMS.circle,
    params: materialParams({
      baseColor: '#43a047',
      roughness: 0.45,
      emissive: '#2e7d32',
      emissiveIntensity: 0.2,
    }),
  },
]

// —— 基础素材 ——

export interface EducationAssetSeed {
  key: string
  category: string
  materialKey: string
  familyKey: string
  variantParams: Record<string, unknown>
  tags: string[]
  name: Localized
  geometry: AssetGeometry
  sortOrder: number
}

const sphere = (radius: number) => ({
  kind: 'primitive' as const,
  shape: 'sphere' as const,
  params: { radius, widthSegments: 24, heightSegments: 16 },
})

function meshSphere(
  id: string,
  name: string,
  position: [number, number, number],
  radius: number,
  parentId: string | null = null,
): CompositeNode {
  return {
    id,
    name,
    parentId,
    type: 'mesh',
    transform: { position, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    geometry: sphere(radius),
    visible: true,
    castShadow: true,
    receiveShadow: true,
  }
}

function atomNucleusGeometry(): AssetGeometry {
  const nodes: CompositeNode[] = []
  for (let index = 0; index < 4; index += 1) {
    const angle = (index / 4) * Math.PI * 2
    nodes.push(
      meshSphere(
        `p${index}`,
        `质子 ${index + 1}`,
        [Math.cos(angle) * 0.055, 0.025, Math.sin(angle) * 0.055],
        0.048,
      ),
    )
  }
  for (let index = 0; index < 4; index += 1) {
    const angle = ((index + 0.5) / 4) * Math.PI * 2
    nodes.push(
      meshSphere(
        `n${index}`,
        `中子 ${index + 1}`,
        [Math.cos(angle) * 0.055, -0.03, Math.sin(angle) * 0.055],
        0.048,
      ),
    )
  }
  return composite(nodes)
}

function bulbGeometry(): AssetGeometry {
  return composite([
    meshCylinder('base', '灯座', [0, 0.03, 0], 0.05, 0.06, null, undefined, 20),
    meshSphere('glass', '灯泡玻璃', [0, 0.13, 0], 0.09),
  ])
}

function batteryGeometry(): AssetGeometry {
  return composite([
    meshCylinder('body', '电池', [0, 0, 0], 0.07, 0.22, null, rotationZ(90), 28),
    meshCylinder('cap', '正极', [0.125, 0, 0], 0.025, 0.03, null, rotationZ(90), 20),
  ])
}

function switchGeometry(): AssetGeometry {
  const lever = meshBox('lever', '闸刀', [0.02, 0.045, 0], [0.11, 0.014, 0.024], null)
  lever.transform.rotation = rotationZ(-12)
  return composite([meshBox('base', '开关底座', [0, 0.015, 0], [0.14, 0.03, 0.08], null), lever])
}

function globeGeometry(): AssetGeometry {
  const nodes: CompositeNode[] = [meshSphere('globe', '地球球体', [0, 0, 0], 0.5)]
  const patches: Array<[[number, number, number], [number, number, number]]> = [
    [
      [0.407, 0.235, 0],
      [0.3, 0.09, 0.26],
    ],
    [
      [-0.08, 0.082, 0.456],
      [0.34, 0.1, 0.28],
    ],
    [
      [0.338, -0.161, 0.284],
      [0.26, 0.08, 0.22],
    ],
    [
      [-0.166, 0.332, -0.288],
      [0.28, 0.09, 0.24],
    ],
    [
      [0.192, -0.27, -0.333],
      [0.24, 0.08, 0.2],
    ],
    [
      [-0.405, 0.041, -0.234],
      [0.22, 0.08, 0.2],
    ],
  ]
  patches.forEach(([position, scale], index) => {
    const patch = meshSphere(`land${index + 1}`, `陆地 ${index + 1}`, position, 1)
    patch.transform.scale = scale
    nodes.push(patch)
  })
  return composite(nodes)
}

function basePairGeometry(): AssetGeometry {
  return composite([
    meshBox('a', '碱基 A', [-0.045, 0, 0], [0.09, 0.012, 0.012], null),
    meshBox('t', '碱基 T', [0.045, 0, 0], [0.09, 0.012, 0.012], null),
  ])
}

function helixSegmentGeometry(): AssetGeometry {
  const nodes: CompositeNode[] = []
  for (let level = 0; level < 6; level += 1) {
    const angle = (level * 30 * Math.PI) / 180
    const y = level * 0.047
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    nodes.push(
      meshSphere(`backA${level}`, `骨架 A ${level + 1}`, [cos * 0.17, y, sin * 0.17], 0.03),
      meshSphere(`backB${level}`, `骨架 B ${level + 1}`, [-cos * 0.17, y, -sin * 0.17], 0.03),
    )
    const halfA = meshBox(
      `baseA${level}`,
      `碱基对 ${level + 1} A 侧`,
      [(cos * 0.17) / 2, y, (sin * 0.17) / 2],
      [0.17, 0.012, 0.012],
      null,
    )
    halfA.transform.rotation = [
      0,
      Math.sin((-level * 15 * Math.PI) / 180),
      0,
      Math.cos((-level * 15 * Math.PI) / 180),
    ]
    const halfB = meshBox(
      `baseB${level}`,
      `碱基对 ${level + 1} B 侧`,
      [(-cos * 0.17) / 2, y, (-sin * 0.17) / 2],
      [0.17, 0.012, 0.012],
      null,
    )
    halfB.transform.rotation = halfA.transform.rotation
    nodes.push(halfA, halfB)
  }
  return composite(nodes)
}

export const EDUCATION_ASSET_SEEDS: EducationAssetSeed[] = [
  {
    key: 'education.chemistry.nucleus',
    category: 'chemistry',
    materialKey: 'edu.proton',
    familyKey: 'education.atom',
    variantParams: { protons: 4, neutrons: 4 },
    tags: ['化学', '原子', '原子核'],
    name: TERMS.nucleus,
    geometry: atomNucleusGeometry(),
    sortOrder: 0,
  },
  {
    key: 'education.chemistry.shell',
    category: 'chemistry',
    materialKey: 'edu.orbit',
    familyKey: 'education.atom',
    variantParams: { radius: 0.3, tube: 0.005 },
    tags: ['化学', '原子', '电子层'],
    name: TERMS.shell,
    geometry: {
      kind: 'primitive',
      shape: 'torus',
      params: { radius: 0.3, tube: 0.005, radialSegments: 8, tubularSegments: 96 },
    },
    sortOrder: 1,
  },
  {
    key: 'education.chemistry.electron',
    category: 'chemistry',
    materialKey: 'edu.electron',
    familyKey: 'education.atom',
    variantParams: { radius: 0.036 },
    tags: ['化学', '原子', '电子'],
    name: TERMS.electron,
    geometry: sphere(0.036),
    sortOrder: 2,
  },
  {
    key: 'education.physics.battery',
    category: 'physics',
    materialKey: 'edu.battery.shell',
    familyKey: 'education.circuit',
    variantParams: { radius: 0.07, height: 0.22 },
    tags: ['物理', '电路', '电源'],
    name: TERMS.battery,
    geometry: batteryGeometry(),
    sortOrder: 3,
  },
  {
    key: 'education.physics.bulb',
    category: 'physics',
    materialKey: 'edu.bulb.glass',
    familyKey: 'education.circuit',
    variantParams: { radius: 0.09 },
    tags: ['物理', '电路', '用电器'],
    name: TERMS.bulb,
    geometry: bulbGeometry(),
    sortOrder: 4,
  },
  {
    key: 'education.physics.switch',
    category: 'physics',
    materialKey: 'edu.switch.body',
    familyKey: 'education.circuit',
    variantParams: { width: 0.14 },
    tags: ['物理', '电路', '开关'],
    name: TERMS.switch,
    geometry: switchGeometry(),
    sortOrder: 5,
  },
  {
    key: 'education.physics.wire',
    category: 'physics',
    materialKey: 'edu.wire.copper',
    familyKey: 'education.circuit',
    variantParams: { length: 0.5, radius: 0.011 },
    tags: ['物理', '电路', '导线'],
    name: TERMS.wire,
    geometry: {
      kind: 'primitive',
      shape: 'cylinder',
      params: { radiusTop: 0.011, radiusBottom: 0.011, height: 0.5, radialSegments: 16 },
    },
    sortOrder: 6,
  },
  {
    key: 'education.geography.globe',
    category: 'geography',
    materialKey: 'edu.earth.surface',
    familyKey: 'education.earth',
    variantParams: { radius: 0.5, landPatches: 6 },
    tags: ['地理', '地球', '球体'],
    name: TERMS.earth,
    geometry: globeGeometry(),
    sortOrder: 7,
  },
  {
    key: 'education.geography.axis',
    category: 'geography',
    materialKey: 'edu.earth.axis',
    familyKey: 'education.earth',
    variantParams: { radius: 0.007, height: 1.36 },
    tags: ['地理', '地球', '地轴'],
    name: TERMS.axis,
    geometry: {
      kind: 'primitive',
      shape: 'cylinder',
      params: { radiusTop: 0.007, radiusBottom: 0.007, height: 1.36, radialSegments: 12 },
    },
    sortOrder: 8,
  },
  {
    key: 'education.geography.equator',
    category: 'geography',
    materialKey: 'edu.earth.equator',
    familyKey: 'education.earth',
    variantParams: { radius: 0.505, tube: 0.006 },
    tags: ['地理', '地球', '赤道'],
    name: TERMS.equator,
    geometry: {
      kind: 'primitive',
      shape: 'torus',
      params: { radius: 0.505, tube: 0.006, radialSegments: 10, tubularSegments: 96 },
    },
    sortOrder: 9,
  },
  {
    key: 'education.math.point',
    category: 'math',
    materialKey: 'edu.math.point',
    familyKey: 'education.math',
    variantParams: { radius: 0.03 },
    tags: ['数学', '几何', '点'],
    name: TERMS.point,
    geometry: sphere(0.03),
    sortOrder: 10,
  },
  {
    key: 'education.math.segment',
    category: 'math',
    materialKey: 'edu.math.line',
    familyKey: 'education.math',
    variantParams: { length: 0.6, radius: 0.006 },
    tags: ['数学', '几何', '线段'],
    name: TERMS.segment,
    geometry: {
      kind: 'primitive',
      shape: 'cylinder',
      params: { radiusTop: 0.006, radiusBottom: 0.006, height: 0.6, radialSegments: 12 },
    },
    sortOrder: 11,
  },
  {
    key: 'education.math.circle',
    category: 'math',
    materialKey: 'edu.math.circle',
    familyKey: 'education.math',
    variantParams: { radius: 0.3, tube: 0.006 },
    tags: ['数学', '几何', '圆'],
    name: TERMS.circle,
    geometry: {
      kind: 'primitive',
      shape: 'torus',
      params: { radius: 0.3, tube: 0.006, radialSegments: 12, tubularSegments: 96 },
    },
    sortOrder: 12,
  },
  {
    key: 'education.biology.basePair',
    category: 'biology',
    materialKey: 'edu.dna.base.a',
    familyKey: 'education.dna',
    variantParams: { width: 0.18, pairType: 'A-T' },
    tags: ['生物', 'DNA', '碱基对'],
    name: TERMS.basePair,
    geometry: basePairGeometry(),
    sortOrder: 13,
  },
  {
    key: 'education.biology.helixSegment',
    category: 'biology',
    materialKey: 'edu.dna.backbone',
    familyKey: 'education.dna',
    variantParams: { levels: 6, radius: 0.17, rise: 0.047 },
    tags: ['生物', 'DNA', '螺旋'],
    name: TERMS.helixSegment,
    geometry: helixSegmentGeometry(),
    sortOrder: 14,
  },
]

/** 素材与模板共用的本地化覆盖检查：14 种语言必须全部有值。 */
export function assertEducationLocalized(label: string, value: Localized): void {
  for (const locale of B3_LOCALES) {
    if (!value[locale]?.trim()) throw new Error(`${label} 缺少 ${locale} 翻译`)
  }
}
