import type {
  CompositeGeometry,
  EnvironmentConfig,
  LightConfig,
  LightKind,
  MaterialParams,
  PrimitiveShape,
  ProjectTypeConfig,
} from '@snap3d/shared'
import {
  assetGeometrySchema,
  computeAssetMetrics,
  DEFAULT_LIGHT_CONFIGS,
  DEFAULT_MATERIAL_PARAMS,
} from '@snap3d/shared'
import { eq } from 'drizzle-orm'

import type { Database } from './client'
import { CONTENT_TRANSLATIONS } from './content-translations'
import { COMPOSITE_ASSET_GEOMETRY } from './seed-composite-geometry'
import {
  assetPresetTranslations,
  assetPresets,
  environmentTranslations,
  environments,
  languages,
  lightTranslations,
  lights,
  materialTranslations,
  materials,
  projectTypeTranslations,
  projectTypes,
} from './schema'

interface ProjectTypeSeed {
  code: string
  name: string
  description: string
  unit: 'm' | 'cm'
  displayUnit: 'm' | 'cm'
  gridSize: number
  sortOrder: number
  config: ProjectTypeConfig
  defaultScene: Record<string, unknown>
}

interface MaterialSeed {
  key: string
  name: string
  params: Partial<MaterialParams>
}

interface EnvironmentSeed {
  key: string
  name: string
  sortOrder: number
  config: EnvironmentConfig
}

interface LightSeed {
  key: string
  name: string
  kind: LightKind
  sortOrder: number
  config: LightConfig
}

type AssetSeed = {
  typeCode: string
  key: string
  category: string
  name: string
  materialKey: string
  triangleCount: number
  tags: string[]
} & (
  | {
      kind?: 'primitive'
      shape: PrimitiveShape
      params: Record<string, number>
      geometry?: never
    }
  | {
      kind: 'composite'
      geometry: CompositeGeometry
      shape?: never
      params?: never
    }
)

const ALL_MATERIAL_KEYS = [
  'metal.brushed',
  'metal.polished',
  'plastic.white',
  'plastic.black',
  'glass.clear',
  'glass.frosted',
  'wood.oak',
  'wood.walnut',
  'fabric.linen',
  'fabric.gray',
  'stone.marble',
  'stone.concrete',
  'ceramic.white',
  'rubber.black',
  'emissive.warm',
  'emissive.cool',
]

const ALL_ENVIRONMENT_KEYS = [
  'studio.soft',
  'studio.highKey',
  'studio.dark',
  'interior.warm',
  'outdoor.daylight',
]

const PROJECT_TYPE_SEEDS: ProjectTypeSeed[] = [
  {
    code: 'generic',
    name: '通用场景',
    description: '商品、装置与概念表达的通用拼装入口。',
    unit: 'm',
    displayUnit: 'm',
    gridSize: 0.1,
    sortOrder: 1,
    config: {
      assetCategories: [
        { key: 'basic', name: '基础几何' },
        { key: 'furniture', name: '家具' },
        { key: 'decor', name: '装饰' },
      ],
      materialKeys: ALL_MATERIAL_KEYS,
      environmentKeys: ALL_ENVIRONMENT_KEYS,
      defaultCamera: { position: [2.4, 1.6, 3.2], target: [0, 0.9, 0], fov: 35 },
      exportDefaults: { format: 'glb', includeLights: true, includeCameras: true, unitScale: 1 },
      sceneLimits: { maxNodes: 500, maxTriangles: 300000, maxShadowLights: 8 },
    },
    defaultScene: { schemaVersion: 1, nodes: [] },
  },
  {
    code: 'appliance',
    name: '家电展示',
    description: '以 cm 建模的家电组合，适合产品详情与电商主图。',
    unit: 'cm',
    displayUnit: 'cm',
    gridSize: 1,
    sortOrder: 2,
    config: {
      assetCategories: [
        { key: 'body', name: '柜体' },
        { key: 'door', name: '门体' },
        { key: 'parts', name: '配件' },
      ],
      materialKeys: [
        'metal.brushed',
        'metal.polished',
        'plastic.white',
        'plastic.black',
        'glass.clear',
        'glass.frosted',
        'ceramic.white',
        'rubber.black',
        'emissive.cool',
      ],
      environmentKeys: ['studio.soft', 'studio.highKey', 'studio.dark'],
      defaultCamera: { position: [2.2, 1.5, 3], target: [0, 0.8, 0], fov: 32 },
      exportDefaults: { format: 'glb', includeLights: true, includeCameras: true, unitScale: 0.01 },
      sceneLimits: { maxNodes: 300, maxTriangles: 200000, maxShadowLights: 6 },
    },
    defaultScene: { schemaVersion: 1, nodes: [] },
  },
  {
    code: 'interior',
    name: '空间布置',
    description: '住宅与商业空间的家具、材质与光照组合。',
    unit: 'm',
    displayUnit: 'm',
    gridSize: 0.05,
    sortOrder: 3,
    config: {
      assetCategories: [
        { key: 'wall', name: '墙面' },
        { key: 'floor', name: '地面' },
        { key: 'furniture', name: '家具' },
        { key: 'decor', name: '装饰' },
      ],
      materialKeys: [
        'wood.oak',
        'wood.walnut',
        'fabric.linen',
        'fabric.gray',
        'stone.marble',
        'stone.concrete',
        'ceramic.white',
        'metal.brushed',
        'emissive.warm',
      ],
      environmentKeys: ['studio.soft', 'interior.warm', 'outdoor.daylight'],
      defaultCamera: { position: [4.2, 2.4, 5.4], target: [0, 1.1, 0], fov: 42 },
      exportDefaults: { format: 'glb', includeLights: true, includeCameras: true, unitScale: 1 },
      sceneLimits: { maxNodes: 500, maxTriangles: 300000, maxShadowLights: 8 },
    },
    defaultScene: { schemaVersion: 1, nodes: [] },
  },
]

const MATERIAL_SEEDS: MaterialSeed[] = [
  {
    key: 'metal.brushed',
    name: '拉丝金属',
    params: {
      baseColor: '#c9ced6',
      metalness: 0.9,
      roughness: 0.35,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'metal.polished',
    name: '抛光金属',
    params: {
      baseColor: '#d8dde3',
      metalness: 0.95,
      roughness: 0.12,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'plastic.white',
    name: '白色塑料',
    params: {
      baseColor: '#f3f4f6',
      metalness: 0,
      roughness: 0.45,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'plastic.black',
    name: '黑色塑料',
    params: {
      baseColor: '#1b1c1f',
      metalness: 0,
      roughness: 0.5,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'glass.clear',
    name: '透明玻璃',
    params: {
      baseColor: '#dff2ff',
      metalness: 0,
      roughness: 0.05,
      opacity: 0.35,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'glass.frosted',
    name: '磨砂玻璃',
    params: {
      baseColor: '#e8f1f5',
      metalness: 0,
      roughness: 0.55,
      opacity: 0.65,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'wood.oak',
    name: '橡木',
    params: {
      baseColor: '#c89b6a',
      metalness: 0,
      roughness: 0.7,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'wood.walnut',
    name: '胡桃木',
    params: {
      baseColor: '#6b4a34',
      metalness: 0,
      roughness: 0.6,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'fabric.linen',
    name: '亚麻织物',
    params: {
      baseColor: '#d9d1c3',
      metalness: 0,
      roughness: 0.9,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'fabric.gray',
    name: '灰色织物',
    params: {
      baseColor: '#8a8f96',
      metalness: 0,
      roughness: 0.85,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'stone.marble',
    name: '大理石',
    params: {
      baseColor: '#e6e8ea',
      metalness: 0,
      roughness: 0.3,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'stone.concrete',
    name: '清水混凝土',
    params: {
      baseColor: '#9ea3a6',
      metalness: 0,
      roughness: 0.8,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'ceramic.white',
    name: '白色陶瓷',
    params: {
      baseColor: '#f5f4f0',
      metalness: 0,
      roughness: 0.25,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'rubber.black',
    name: '黑色橡胶',
    params: {
      baseColor: '#26272a',
      metalness: 0,
      roughness: 0.95,
      opacity: 1,
      emissive: '#000000',
      emissiveIntensity: 0,
    },
  },
  {
    key: 'emissive.warm',
    name: '暖光自发光',
    params: {
      baseColor: '#fff2d6',
      metalness: 0,
      roughness: 0.5,
      opacity: 1,
      emissive: '#ffb46b',
      emissiveIntensity: 1.6,
    },
  },
  {
    key: 'emissive.cool',
    name: '冷光自发光',
    params: {
      baseColor: '#e6f4ff',
      metalness: 0,
      roughness: 0.5,
      opacity: 1,
      emissive: '#6bc8ff',
      emissiveIntensity: 1.4,
    },
  },
]

const ENVIRONMENT_SEEDS: EnvironmentSeed[] = [
  {
    key: 'studio.soft',
    name: '柔光棚拍',
    sortOrder: 1,
    config: {
      background: { type: 'color', color: '#14161a', from: '#14161a', to: '#23272d' },
      exposure: 1,
      toneMapping: 'ACESFilmic',
      ground: true,
      lights: [
        {
          kind: 'hemisphere',
          color: '#ffffff',
          intensity: 0.7,
          position: [0, 5, 0],
          castShadow: false,
        },
        {
          kind: 'directional',
          color: '#ffffff',
          intensity: 2.2,
          position: [3, 5, 4],
          castShadow: true,
        },
      ],
    },
  },
  {
    key: 'studio.highKey',
    name: '高调白棚',
    sortOrder: 2,
    config: {
      background: { type: 'color', color: '#eef1f4', from: '#eef1f4', to: '#ffffff' },
      exposure: 1.2,
      toneMapping: 'Neutral',
      ground: true,
      lights: [
        {
          kind: 'hemisphere',
          color: '#ffffff',
          intensity: 1.1,
          position: [0, 5, 0],
          castShadow: false,
        },
        {
          kind: 'directional',
          color: '#ffffff',
          intensity: 3,
          position: [2, 6, 3],
          castShadow: true,
        },
      ],
    },
  },
  {
    key: 'studio.dark',
    name: '暗调硬光',
    sortOrder: 3,
    config: {
      background: { type: 'color', color: '#0a0b0d', from: '#0a0b0d', to: '#16181c' },
      exposure: 0.9,
      toneMapping: 'ACESFilmic',
      ground: true,
      lights: [
        {
          kind: 'hemisphere',
          color: '#ffffff',
          intensity: 0.3,
          position: [0, 5, 0],
          castShadow: false,
        },
        {
          kind: 'spot',
          color: '#ffffff',
          intensity: 6,
          position: [2.5, 4.5, 2.5],
          castShadow: true,
        },
      ],
    },
  },
  {
    key: 'interior.warm',
    name: '暖色室内',
    sortOrder: 4,
    config: {
      background: { type: 'color', color: '#2a211b', from: '#2a211b', to: '#3b2e24' },
      exposure: 1.1,
      toneMapping: 'AgX',
      ground: true,
      lights: [
        {
          kind: 'hemisphere',
          color: '#ffd7a8',
          intensity: 0.5,
          position: [0, 4, 0],
          castShadow: false,
        },
        {
          kind: 'point',
          color: '#ffb46b',
          intensity: 8,
          position: [1.5, 2.6, 1.2],
          castShadow: true,
        },
      ],
    },
  },
  {
    key: 'outdoor.daylight',
    name: '户外日光',
    sortOrder: 5,
    config: {
      background: { type: 'gradient', color: '#9cc9ff', from: '#9cc9ff', to: '#e8f3ff' },
      exposure: 1,
      toneMapping: 'ACESFilmic',
      ground: true,
      lights: [
        {
          kind: 'hemisphere',
          color: '#dceeff',
          intensity: 1,
          position: [0, 8, 0],
          castShadow: false,
        },
        {
          kind: 'directional',
          color: '#fff4e0',
          intensity: 3.2,
          position: [5, 8, 4],
          castShadow: true,
        },
      ],
    },
  },
]

const LIGHT_SEEDS: LightSeed[] = [
  {
    key: 'light.ambient',
    name: '环境光',
    kind: 'ambient',
    sortOrder: 1,
    config: DEFAULT_LIGHT_CONFIGS.ambient,
  },
  {
    key: 'light.hemisphere',
    name: '半球光',
    kind: 'hemisphere',
    sortOrder: 2,
    config: DEFAULT_LIGHT_CONFIGS.hemisphere,
  },
  {
    key: 'light.directional',
    name: '平行光',
    kind: 'directional',
    sortOrder: 3,
    config: DEFAULT_LIGHT_CONFIGS.directional,
  },
  {
    key: 'light.point',
    name: '点光',
    kind: 'point',
    sortOrder: 4,
    config: DEFAULT_LIGHT_CONFIGS.point,
  },
  {
    key: 'light.spot',
    name: '聚光',
    kind: 'spot',
    sortOrder: 5,
    config: DEFAULT_LIGHT_CONFIGS.spot,
  },
]

const ASSET_SEEDS: AssetSeed[] = [
  // 通用场景
  {
    typeCode: 'generic',
    key: 'generic.basic.box',
    category: 'basic',
    name: '基础方块',
    shape: 'box',
    params: { width: 1, height: 1, depth: 1 },
    materialKey: 'plastic.white',
    triangleCount: 12,
    tags: ['基础', '方块'],
  },
  {
    typeCode: 'generic',
    key: 'generic.basic.sphere',
    category: 'basic',
    name: '基础球体',
    shape: 'sphere',
    params: { radius: 0.5, widthSegments: 32, heightSegments: 16 },
    materialKey: 'plastic.white',
    triangleCount: 960,
    tags: ['基础', '球体'],
  },
  {
    typeCode: 'generic',
    key: 'generic.basic.cylinder',
    category: 'basic',
    name: '基础圆柱',
    shape: 'cylinder',
    params: { radiusTop: 0.5, radiusBottom: 0.5, height: 1, radialSegments: 32 },
    materialKey: 'metal.brushed',
    triangleCount: 192,
    tags: ['基础', '圆柱'],
  },
  {
    typeCode: 'generic',
    key: 'generic.basic.ring',
    category: 'basic',
    name: '圆环',
    shape: 'torus',
    params: { radius: 0.5, tube: 0.2, radialSegments: 16, tubularSegments: 64 },
    materialKey: 'metal.polished',
    triangleCount: 2048,
    tags: ['基础', '圆环'],
  },
  {
    typeCode: 'generic',
    key: 'generic.furniture.sofa',
    category: 'furniture',
    name: '双人沙发',
    shape: 'box',
    params: { width: 1.8, height: 0.8, depth: 0.9 },
    materialKey: 'fabric.gray',
    triangleCount: 12,
    tags: ['家具', '沙发'],
  },
  {
    typeCode: 'generic',
    key: 'generic.furniture.table',
    category: 'furniture',
    name: '餐桌',
    shape: 'box',
    params: { width: 1.6, height: 0.75, depth: 0.9 },
    materialKey: 'wood.oak',
    triangleCount: 12,
    tags: ['家具', '桌子'],
  },
  {
    typeCode: 'generic',
    key: 'generic.furniture.chair',
    category: 'furniture',
    name: '餐椅',
    shape: 'box',
    params: { width: 0.5, height: 0.9, depth: 0.5 },
    materialKey: 'wood.walnut',
    triangleCount: 12,
    tags: ['家具', '椅子'],
  },
  {
    typeCode: 'generic',
    key: 'generic.furniture.cabinet',
    category: 'furniture',
    name: '储物柜',
    shape: 'roundedBox',
    params: { width: 1.2, height: 1.8, depth: 0.45, radius: 0.04, segments: 4 },
    materialKey: 'plastic.white',
    triangleCount: 480,
    tags: ['家具', '柜子'],
  },
  {
    typeCode: 'generic',
    key: 'generic.decor.vase',
    category: 'decor',
    name: '落地花瓶',
    shape: 'cylinder',
    params: { radiusTop: 0.22, radiusBottom: 0.3, height: 0.9, radialSegments: 32 },
    materialKey: 'ceramic.white',
    triangleCount: 192,
    tags: ['装饰', '花瓶'],
  },
  {
    typeCode: 'generic',
    key: 'generic.decor.plant',
    category: 'decor',
    name: '绿植',
    shape: 'sphere',
    params: { radius: 0.45, widthSegments: 24, heightSegments: 16 },
    materialKey: 'emissive.warm',
    triangleCount: 720,
    tags: ['装饰', '植物'],
  },
  {
    typeCode: 'generic',
    key: 'generic.decor.frame',
    category: 'decor',
    name: '画框',
    shape: 'box',
    params: { width: 0.8, height: 1.1, depth: 0.05 },
    materialKey: 'wood.walnut',
    triangleCount: 12,
    tags: ['装饰', '画框'],
  },
  {
    typeCode: 'generic',
    key: 'generic.decor.rug',
    category: 'decor',
    name: '地毯',
    shape: 'plane',
    params: { width: 2.4, height: 1.6 },
    materialKey: 'fabric.linen',
    triangleCount: 2,
    tags: ['装饰', '地毯'],
  },

  // 家电展示
  {
    typeCode: 'appliance',
    key: 'appliance.body.fridge',
    category: 'body',
    name: '双开门冰箱',
    kind: 'composite',
    geometry: COMPOSITE_ASSET_GEOMETRY['appliance.body.fridge'],
    materialKey: 'metal.brushed',
    triangleCount: 12,
    tags: ['家电', '冰箱'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.body.washer',
    category: 'body',
    name: '洗衣机',
    kind: 'composite',
    geometry: COMPOSITE_ASSET_GEOMETRY['appliance.body.washer'],
    materialKey: 'plastic.white',
    triangleCount: 12,
    tags: ['家电', '洗衣机'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.body.cabinet',
    category: 'body',
    name: '厨房橱柜',
    shape: 'box',
    params: { width: 120, height: 90, depth: 60 },
    materialKey: 'wood.oak',
    triangleCount: 12,
    tags: ['家电', '橱柜'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.door.fridge',
    category: 'door',
    name: '冰箱门体',
    shape: 'roundedBox',
    params: { width: 88, height: 176, depth: 6, radius: 1, segments: 4 },
    materialKey: 'metal.polished',
    triangleCount: 480,
    tags: ['门体', '冰箱'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.door.oven',
    category: 'door',
    name: '烤箱门',
    shape: 'box',
    params: { width: 60, height: 45, depth: 4 },
    materialKey: 'glass.clear',
    triangleCount: 12,
    tags: ['门体', '烤箱'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.door.glass',
    category: 'door',
    name: '玻璃门',
    shape: 'box',
    params: { width: 70, height: 180, depth: 3 },
    materialKey: 'glass.frosted',
    triangleCount: 12,
    tags: ['门体', '玻璃'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.parts.handle',
    category: 'parts',
    name: '柜门拉手',
    shape: 'roundedBox',
    params: { width: 3, height: 30, depth: 2, radius: 0.5, segments: 4 },
    materialKey: 'metal.polished',
    triangleCount: 480,
    tags: ['配件', '拉手'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.parts.leg',
    category: 'parts',
    name: '调节支脚',
    shape: 'cylinder',
    params: { radiusTop: 2, radiusBottom: 2.4, height: 8, radialSegments: 24 },
    materialKey: 'rubber.black',
    triangleCount: 144,
    tags: ['配件', '支脚'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.parts.shelf',
    category: 'parts',
    name: '层板',
    shape: 'box',
    params: { width: 58, height: 3, depth: 55 },
    materialKey: 'glass.clear',
    triangleCount: 12,
    tags: ['配件', '层板'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.parts.knob',
    category: 'parts',
    name: '旋钮',
    shape: 'cylinder',
    params: { radiusTop: 3, radiusBottom: 3, height: 3, radialSegments: 32 },
    materialKey: 'plastic.black',
    triangleCount: 192,
    tags: ['配件', '旋钮'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.parts.vent',
    category: 'parts',
    name: '散热格栅',
    shape: 'box',
    params: { width: 50, height: 12, depth: 2 },
    materialKey: 'plastic.black',
    triangleCount: 12,
    tags: ['配件', '散热'],
  },
  {
    typeCode: 'appliance',
    key: 'appliance.parts.panel',
    category: 'parts',
    name: '控制面板',
    shape: 'box',
    params: { width: 30, height: 10, depth: 2 },
    materialKey: 'emissive.cool',
    triangleCount: 12,
    tags: ['配件', '面板'],
  },

  // 空间布置
  {
    typeCode: 'interior',
    key: 'interior.wall.panel',
    category: 'wall',
    name: '墙板',
    shape: 'box',
    params: { width: 4, height: 2.8, depth: 0.12 },
    materialKey: 'stone.concrete',
    triangleCount: 12,
    tags: ['墙面', '墙板'],
  },
  {
    typeCode: 'interior',
    key: 'interior.wall.window',
    category: 'wall',
    name: '落地窗',
    shape: 'box',
    params: { width: 2.4, height: 2.4, depth: 0.08 },
    materialKey: 'glass.clear',
    triangleCount: 12,
    tags: ['墙面', '窗户'],
  },
  {
    typeCode: 'interior',
    key: 'interior.wall.door',
    category: 'wall',
    name: '房门',
    shape: 'roundedBox',
    params: { width: 0.9, height: 2.1, depth: 0.05, radius: 0.02, segments: 3 },
    materialKey: 'wood.oak',
    triangleCount: 360,
    tags: ['墙面', '门'],
  },
  {
    typeCode: 'interior',
    key: 'interior.floor.tile',
    category: 'floor',
    name: '地砖',
    shape: 'box',
    params: { width: 1, height: 0.02, depth: 1 },
    materialKey: 'stone.marble',
    triangleCount: 12,
    tags: ['地面', '地砖'],
  },
  {
    typeCode: 'interior',
    key: 'interior.floor.rug',
    category: 'floor',
    name: '客厅地毯',
    shape: 'plane',
    params: { width: 3.2, height: 2.2 },
    materialKey: 'fabric.linen',
    triangleCount: 2,
    tags: ['地面', '地毯'],
  },
  {
    typeCode: 'interior',
    key: 'interior.floor.platform',
    category: 'floor',
    name: '地台',
    shape: 'box',
    params: { width: 5, height: 0.15, depth: 4 },
    materialKey: 'wood.walnut',
    triangleCount: 12,
    tags: ['地面', '地台'],
  },
  {
    typeCode: 'interior',
    key: 'interior.furniture.sofa',
    category: 'furniture',
    name: '布艺沙发',
    kind: 'composite',
    geometry: COMPOSITE_ASSET_GEOMETRY['interior.furniture.sofa'],
    materialKey: 'fabric.gray',
    triangleCount: 480,
    tags: ['家具', '沙发'],
  },
  {
    typeCode: 'interior',
    key: 'interior.furniture.table',
    category: 'furniture',
    name: '茶几',
    kind: 'composite',
    geometry: COMPOSITE_ASSET_GEOMETRY['interior.furniture.table'],
    materialKey: 'stone.marble',
    triangleCount: 12,
    tags: ['家具', '茶几'],
  },
  {
    typeCode: 'interior',
    key: 'interior.furniture.shelf',
    category: 'furniture',
    name: '置物架',
    shape: 'box',
    params: { width: 1.2, height: 1.9, depth: 0.35 },
    materialKey: 'wood.oak',
    triangleCount: 12,
    tags: ['家具', '置物架'],
  },
  {
    typeCode: 'interior',
    key: 'interior.decor.plant',
    category: 'decor',
    name: '室内绿植',
    shape: 'sphere',
    params: { radius: 0.55, widthSegments: 24, heightSegments: 16 },
    materialKey: 'emissive.warm',
    triangleCount: 720,
    tags: ['装饰', '植物'],
  },
  {
    typeCode: 'interior',
    key: 'interior.decor.lamp',
    category: 'decor',
    name: '落地灯',
    shape: 'cylinder',
    params: { radiusTop: 0.18, radiusBottom: 0.26, height: 1.6, radialSegments: 24 },
    materialKey: 'metal.brushed',
    triangleCount: 144,
    tags: ['装饰', '灯具'],
  },
  {
    typeCode: 'interior',
    key: 'interior.decor.painting',
    category: 'decor',
    name: '挂画',
    shape: 'box',
    params: { width: 1.1, height: 0.8, depth: 0.04 },
    materialKey: 'wood.walnut',
    triangleCount: 12,
    tags: ['装饰', '挂画'],
  },
]

/** 业务配置种子：全部按唯一键 upsert，重复执行不会产生重复数据。 */
export async function seedContent(db: Database): Promise<void> {
  const now = new Date()
  const projectTypeIds = new Map<string, string>()

  // 全量翻译表：默认语言翻译与主表内容一起写入，保证默认语言覆盖率 100%。
  const [defaultLanguage] = await db
    .select({ code: languages.code })
    .from(languages)
    .where(eq(languages.isDefault, true))
    .limit(1)
  const defaultLocale = defaultLanguage?.code
  // 默认语言不是 zh-CN 时，优先使用词表中的对应语言，避免把中文种子写入默认翻译。
  const localized = defaultLocale ? CONTENT_TRANSLATIONS[defaultLocale] : undefined

  for (const seed of PROJECT_TYPE_SEEDS) {
    const [row] = await db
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
      .onConflictDoUpdate({
        target: projectTypes.code,
        set: {
          unit: seed.unit,
          displayUnit: seed.displayUnit,
          gridSize: String(seed.gridSize),
          config: seed.config,
          defaultScene: seed.defaultScene,
          isActive: true,
          sortOrder: seed.sortOrder,
          updatedAt: now,
        },
      })
      .returning({ id: projectTypes.id })

    if (!row) throw new Error(`failed to seed project type ${seed.code}`)
    projectTypeIds.set(seed.code, row.id)

    if (defaultLocale) {
      await db
        .insert(projectTypeTranslations)
        .values({
          projectTypeId: row.id,
          locale: defaultLocale,
          name: localized?.projectTypes[seed.code]?.name ?? seed.name,
          description: localized?.projectTypes[seed.code]?.description ?? seed.description,
        })
        .onConflictDoUpdate({
          target: [projectTypeTranslations.projectTypeId, projectTypeTranslations.locale],
          set: {
            name: localized?.projectTypes[seed.code]?.name ?? seed.name,
            description: localized?.projectTypes[seed.code]?.description ?? seed.description,
            updatedAt: now,
          },
        })
    }
  }

  const materialIds = new Map<string, string>()
  const materialParamsByKey = new Map<string, MaterialParams>()

  for (const seed of MATERIAL_SEEDS) {
    const params = { ...DEFAULT_MATERIAL_PARAMS, ...seed.params }
    const [row] = await db
      .insert(materials)
      .values({
        key: seed.key,
        ownerId: null,
        projectTypeId: null,
        params,
        isSystem: true,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: materials.key,
        set: {
          params,
          isSystem: true,
          isActive: true,
          updatedAt: now,
        },
      })
      .returning({ id: materials.id })

    if (!row) throw new Error(`failed to seed material ${seed.key}`)
    materialIds.set(seed.key, row.id)
    materialParamsByKey.set(seed.key, params)

    if (defaultLocale) {
      await db
        .insert(materialTranslations)
        .values({
          materialId: row.id,
          locale: defaultLocale,
          name: localized?.materials[seed.key]?.name ?? seed.name,
        })
        .onConflictDoUpdate({
          target: [materialTranslations.materialId, materialTranslations.locale],
          set: { name: localized?.materials[seed.key]?.name ?? seed.name, updatedAt: now },
        })
    }
  }

  const environmentIds = new Map<string, string>()

  for (const seed of ENVIRONMENT_SEEDS) {
    const [row] = await db
      .insert(environments)
      .values({
        key: seed.key,
        projectTypeId: null,
        config: seed.config,
        isSystem: true,
        isActive: true,
        sortOrder: seed.sortOrder,
      })
      .onConflictDoUpdate({
        target: environments.key,
        set: {
          config: seed.config,
          isSystem: true,
          isActive: true,
          sortOrder: seed.sortOrder,
          updatedAt: now,
        },
      })
      .returning({ id: environments.id })

    if (!row) throw new Error(`failed to seed environment ${seed.key}`)
    environmentIds.set(seed.key, row.id)

    if (defaultLocale) {
      await db
        .insert(environmentTranslations)
        .values({
          environmentId: row.id,
          locale: defaultLocale,
          name: localized?.environments[seed.key]?.name ?? seed.name,
        })
        .onConflictDoUpdate({
          target: [environmentTranslations.environmentId, environmentTranslations.locale],
          set: { name: localized?.environments[seed.key]?.name ?? seed.name, updatedAt: now },
        })
    }
  }

  const lightIds = new Map<string, string>()

  for (const seed of LIGHT_SEEDS) {
    const [row] = await db
      .insert(lights)
      .values({
        key: seed.key,
        projectTypeId: null,
        kind: seed.kind,
        config: seed.config,
        isSystem: true,
        isActive: true,
        sortOrder: seed.sortOrder,
      })
      .onConflictDoUpdate({
        target: lights.key,
        set: {
          kind: seed.kind,
          config: seed.config,
          isSystem: true,
          isActive: true,
          sortOrder: seed.sortOrder,
          updatedAt: now,
        },
      })
      .returning({ id: lights.id })

    if (!row) throw new Error(`failed to seed light ${seed.key}`)
    lightIds.set(seed.key, row.id)

    if (defaultLocale) {
      await db
        .insert(lightTranslations)
        .values({
          lightId: row.id,
          locale: defaultLocale,
          name: localized?.lights[seed.key]?.name ?? seed.name,
        })
        .onConflictDoUpdate({
          target: [lightTranslations.lightId, lightTranslations.locale],
          set: { name: localized?.lights[seed.key]?.name ?? seed.name, updatedAt: now },
        })
    }

    // 语言包不含 zh-CN（默认语言是 en-US 时），灯光种子名本身就是简体中文，单独回填。
    await db
      .insert(lightTranslations)
      .values({ lightId: row.id, locale: 'zh-CN', name: seed.name })
      .onConflictDoUpdate({
        target: [lightTranslations.lightId, lightTranslations.locale],
        set: { name: seed.name, updatedAt: now },
      })
  }

  const assetIds = new Map<string, string>()

  for (const [index, seed] of ASSET_SEEDS.entries()) {
    const projectTypeId = projectTypeIds.get(seed.typeCode)
    const materialId = materialIds.get(seed.materialKey)
    if (!projectTypeId) throw new Error(`missing project type ${seed.typeCode}`)
    if (!materialId) throw new Error(`missing material ${seed.materialKey}`)

    const kind = seed.kind ?? 'primitive'
    const geometry =
      seed.kind === 'composite'
        ? assetGeometrySchema.parse(seed.geometry)
        : assetGeometrySchema.parse({
            kind: 'primitive',
            shape: seed.shape,
            params: seed.params,
          })
    const meta = computeAssetMetrics(geometry, materialParamsByKey.get(seed.materialKey) ?? null)

    const [row] = await db
      .insert(assetPresets)
      .values({
        key: seed.key,
        projectTypeId,
        category: seed.category,
        kind,
        geometry,
        materialId,
        triangleCount: seed.triangleCount,
        tags: seed.tags,
        isSystem: true,
        isActive: true,
        sortOrder: index,
        source: 'system',
        reviewStatus: 'approved',
        bbox: meta.bbox,
        anchors: meta.anchors,
        metrics: meta.metrics,
      })
      .onConflictDoUpdate({
        target: assetPresets.key,
        set: {
          projectTypeId,
          category: seed.category,
          kind,
          geometry,
          materialId,
          triangleCount: seed.triangleCount,
          tags: seed.tags,
          isSystem: true,
          isActive: true,
          sortOrder: index,
          source: 'system',
          reviewStatus: 'approved',
          bbox: meta.bbox,
          anchors: meta.anchors,
          metrics: meta.metrics,
          updatedAt: now,
        },
      })
      .returning({ id: assetPresets.id })

    if (!row) throw new Error(`failed to seed asset ${seed.key}`)
    assetIds.set(seed.key, row.id)

    if (defaultLocale) {
      await db
        .insert(assetPresetTranslations)
        .values({
          assetPresetId: row.id,
          locale: defaultLocale,
          name: localized?.assets[seed.key]?.name ?? seed.name,
        })
        .onConflictDoUpdate({
          target: [assetPresetTranslations.assetPresetId, assetPresetTranslations.locale],
          set: { name: localized?.assets[seed.key]?.name ?? seed.name, updatedAt: now },
        })
    }
  }

  // 其余语言的内容翻译：按稳定 key 映射实体 ID，逐条 upsert。
  for (const [locale, pack] of Object.entries(CONTENT_TRANSLATIONS)) {
    for (const [code, text] of Object.entries(pack.projectTypes)) {
      const id = projectTypeIds.get(code)
      if (!id) continue
      await db
        .insert(projectTypeTranslations)
        .values({
          projectTypeId: id,
          locale,
          name: text.name,
          description: text.description ?? null,
        })
        .onConflictDoUpdate({
          target: [projectTypeTranslations.projectTypeId, projectTypeTranslations.locale],
          set: { name: text.name, description: text.description ?? null, updatedAt: now },
        })
    }

    for (const [key, text] of Object.entries(pack.materials)) {
      const id = materialIds.get(key)
      if (!id) continue
      await db
        .insert(materialTranslations)
        .values({ materialId: id, locale, name: text.name })
        .onConflictDoUpdate({
          target: [materialTranslations.materialId, materialTranslations.locale],
          set: { name: text.name, updatedAt: now },
        })
    }

    for (const [key, text] of Object.entries(pack.environments)) {
      const id = environmentIds.get(key)
      if (!id) continue
      await db
        .insert(environmentTranslations)
        .values({ environmentId: id, locale, name: text.name })
        .onConflictDoUpdate({
          target: [environmentTranslations.environmentId, environmentTranslations.locale],
          set: { name: text.name, updatedAt: now },
        })
    }

    for (const [key, text] of Object.entries(pack.lights)) {
      const id = lightIds.get(key)
      if (!id) continue
      await db
        .insert(lightTranslations)
        .values({ lightId: id, locale, name: text.name })
        .onConflictDoUpdate({
          target: [lightTranslations.lightId, lightTranslations.locale],
          set: { name: text.name, updatedAt: now },
        })
    }

    for (const [key, text] of Object.entries(pack.assets)) {
      const id = assetIds.get(key)
      if (!id) continue
      await db
        .insert(assetPresetTranslations)
        .values({ assetPresetId: id, locale, name: text.name })
        .onConflictDoUpdate({
          target: [assetPresetTranslations.assetPresetId, assetPresetTranslations.locale],
          set: { name: text.name, updatedAt: now },
        })
    }
  }
}
