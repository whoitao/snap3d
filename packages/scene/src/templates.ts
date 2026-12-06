import { createDefaultMaterial, createDefaultScene, type DefaultCameraInput } from './defaults'
import type { LightSceneNode, MeshSceneNode, Scene, SceneMaterial, SceneNode } from './schema'

/** M7 三类入门模板；未知 code 回退到通用展台。 */
export type TemplateSceneCode = 'generic' | 'appliance' | 'interior'

export interface CreateTemplateSceneOptions {
  camera?: DefaultCameraInput
  now?: Date
}

const CAMERA_ID = 'cam_main0000000'

const MATERIAL_IDS = {
  default: 'mat_default0000',
  metal: 'mat_metal00000',
  dark: 'mat_dark000000',
  wood: 'mat_wood000000',
  fabric: 'mat_fabric0000',
  accent: 'mat_accent0000',
} as const

function material(name: string, params: Partial<SceneMaterial>): SceneMaterial {
  return {
    ...createDefaultMaterial(),
    name,
    ...params,
  }
}

function templateMaterials(): Record<string, SceneMaterial> {
  return {
    [MATERIAL_IDS.default]: createDefaultMaterial(),
    [MATERIAL_IDS.metal]: material('拉丝金属', {
      baseColor: '#b8bec7',
      metalness: 0.92,
      roughness: 0.3,
    }),
    [MATERIAL_IDS.dark]: material('深色金属', {
      baseColor: '#23272d',
      metalness: 0.55,
      roughness: 0.42,
    }),
    [MATERIAL_IDS.wood]: material('木纹', {
      baseColor: '#8a5a35',
      metalness: 0,
      roughness: 0.72,
    }),
    [MATERIAL_IDS.fabric]: material('布艺', {
      baseColor: '#6b7a8f',
      metalness: 0,
      roughness: 0.92,
    }),
    [MATERIAL_IDS.accent]: material('暖光罩', {
      baseColor: '#f3d9a4',
      metalness: 0,
      roughness: 0.5,
      emissive: '#ffd9a0',
      emissiveIntensity: 1.2,
    }),
  }
}

const box = (width: number, height: number, depth: number) => ({
  kind: 'primitive' as const,
  shape: 'box' as const,
  params: { width, height, depth },
})

const plane = (width: number, height: number) => ({
  kind: 'primitive' as const,
  shape: 'plane' as const,
  params: { width, height },
})

const sphere = (radius: number) => ({
  kind: 'primitive' as const,
  shape: 'sphere' as const,
  params: { radius, widthSegments: 32, heightSegments: 16 },
})

const cylinder = (radius: number, height: number) => ({
  kind: 'primitive' as const,
  shape: 'cylinder' as const,
  params: { radiusTop: radius, radiusBottom: radius, height, radialSegments: 32 },
})

const cone = (radius: number, height: number) => ({
  kind: 'primitive' as const,
  shape: 'cone' as const,
  params: { radius, height, radialSegments: 32 },
})

const torus = (radius: number, tube: number) => ({
  kind: 'primitive' as const,
  shape: 'torus' as const,
  params: { radius, tube, radialSegments: 16, tubularSegments: 64 },
})

/** 绕 Y 轴旋转的角度（度）转四元数。 */
function rotationY(degrees: number): [number, number, number, number] {
  const half = (degrees * Math.PI) / 360
  return [0, Math.sin(half), 0, Math.cos(half)]
}

function rotationX(degrees: number): [number, number, number, number] {
  const half = (degrees * Math.PI) / 360
  return [Math.sin(half), 0, 0, Math.cos(half)]
}

interface MeshInput {
  id: string
  name: string
  parentId?: string | null
  position: [number, number, number]
  geometry: MeshSceneNode['geometry']
  materialId: string
  rotation?: [number, number, number, number]
  castShadow?: boolean
  receiveShadow?: boolean
}

function mesh(input: MeshInput): MeshSceneNode {
  return {
    id: input.id,
    type: 'mesh',
    name: input.name,
    parentId: input.parentId ?? null,
    transform: {
      position: input.position,
      rotation: input.rotation ?? [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    geometry: input.geometry,
    materialId: input.materialId,
    visible: true,
    locked: false,
    castShadow: input.castShadow ?? true,
    receiveShadow: input.receiveShadow ?? true,
  }
}

function group(
  id: string,
  name: string,
  position: [number, number, number],
  rotation?: [number, number, number, number],
): SceneNode {
  return {
    id,
    type: 'group',
    name,
    parentId: null,
    transform: {
      position,
      rotation: rotation ?? [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    visible: true,
    locked: false,
  }
}

function directionalLight(
  id: string,
  name: string,
  position: [number, number, number],
  target: [number, number, number],
  intensity: number,
): LightSceneNode {
  return {
    id,
    type: 'light',
    name,
    parentId: null,
    transform: { position, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    light: {
      kind: 'directional',
      color: '#ffffff',
      intensity,
      target,
      castShadow: true,
    },
    visible: true,
    locked: false,
  }
}

/** 冰箱模板：开放箱体 + 双层门 + 层架 + 把手，门体使用拉丝金属。 */
function applianceNodes(): SceneNode[] {
  const fridge = group('n_fridge000001', '冰箱', [0, 0, 0])
  fridge.parentId = null

  const body: SceneNode[] = [
    mesh({
      id: 'n_fridgeback01',
      name: '背板',
      parentId: fridge.id,
      position: [0, 0.8, -0.3],
      geometry: box(0.72, 1.6, 0.04),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_fridgesideL1',
      name: '左侧板',
      parentId: fridge.id,
      position: [-0.36, 0.8, 0],
      geometry: box(0.04, 1.6, 0.62),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_fridgesideR1',
      name: '右侧板',
      parentId: fridge.id,
      position: [0.36, 0.8, 0],
      geometry: box(0.04, 1.6, 0.62),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_fridgetop001',
      name: '顶板',
      parentId: fridge.id,
      position: [0, 1.58, 0],
      geometry: box(0.72, 0.04, 0.62),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_fridgebot001',
      name: '底板',
      parentId: fridge.id,
      position: [0, 0.02, 0],
      geometry: box(0.72, 0.04, 0.62),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_fridgeshelf1',
      name: '上层架',
      parentId: fridge.id,
      position: [0, 1.06, 0],
      geometry: box(0.68, 0.02, 0.55),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_fridgeshelf2',
      name: '下层架',
      parentId: fridge.id,
      position: [0, 0.66, 0],
      geometry: box(0.68, 0.02, 0.55),
      materialId: MATERIAL_IDS.dark,
    }),
  ]

  const upperHinge = group('n_fridgehingU1', '冷藏门铰链', [-0.35, 1.12, 0.31], rotationY(-28))
  upperHinge.parentId = fridge.id
  const lowerHinge = group('n_fridgehingL1', '冷冻门铰链', [-0.35, 0.42, 0.31], rotationY(-20))
  lowerHinge.parentId = fridge.id

  const doors: SceneNode[] = [
    upperHinge,
    lowerHinge,
    mesh({
      id: 'n_fridgedoorU1',
      name: '冷藏门',
      parentId: upperHinge.id,
      position: [0.35, 0, 0],
      geometry: box(0.7, 0.72, 0.04),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_fridgehandU1',
      name: '上把手',
      parentId: upperHinge.id,
      position: [0.66, 0, 0.04],
      geometry: cylinder(0.018, 0.42),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_fridgedoorL1',
      name: '冷冻门',
      parentId: lowerHinge.id,
      position: [0.35, 0, 0],
      geometry: box(0.7, 0.46, 0.04),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_fridgehandL1',
      name: '下把手',
      parentId: lowerHinge.id,
      position: [0.66, 0, 0.04],
      geometry: cylinder(0.018, 0.3),
      materialId: MATERIAL_IDS.dark,
    }),
  ]

  return [fridge, ...body, ...doors]
}

/** 通用展台模板：地台与三件展品，适合商品组合展示。 */
function genericNodes(): SceneNode[] {
  return [
    mesh({
      id: 'n_stagebase01',
      name: '圆形地台',
      position: [0, 0.03, 0],
      geometry: cylinder(1.1, 0.06),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_stagetop001',
      name: '展台台面',
      position: [0, 0.12, 0],
      geometry: box(1.4, 0.12, 1),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_stageitem01',
      name: '展品球',
      position: [-0.38, 0.46, 0.05],
      geometry: sphere(0.28),
      materialId: MATERIAL_IDS.accent,
    }),
    mesh({
      id: 'n_stageitem02',
      name: '展品圆环',
      position: [0, 0.52, 0],
      geometry: torus(0.26, 0.07),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_stageitem03',
      name: '展品圆锥',
      position: [0.4, 0.4, 0],
      geometry: cone(0.22, 0.44),
      materialId: MATERIAL_IDS.wood,
    }),
    directionalLight('n_stagelight1', '主光', [3, 5, 4], [0, 0.6, 0], 2.2),
  ]
}

/** 室内模板：地面、两面墙、沙发、茶几与落地灯。 */
function interiorNodes(): SceneNode[] {
  const sofa = group('n_sofa0000001', '沙发', [0, 0, -1])
  sofa.parentId = null

  return [
    mesh({
      id: 'n_roomfloor01',
      name: '地面',
      position: [0, 0, 0],
      geometry: plane(5, 4),
      materialId: MATERIAL_IDS.wood,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    mesh({
      id: 'n_roomwallB01',
      name: '后墙',
      position: [0, 1.3, -2],
      geometry: box(5, 2.6, 0.08),
      materialId: MATERIAL_IDS.default,
      castShadow: false,
    }),
    mesh({
      id: 'n_roomwallL01',
      name: '左墙',
      position: [-2.5, 1.3, 0],
      geometry: box(0.08, 2.6, 4),
      materialId: MATERIAL_IDS.default,
      castShadow: false,
    }),
    sofa,
    mesh({
      id: 'n_sofaSeat001',
      name: '坐垫',
      parentId: sofa.id,
      position: [0, 0.35, 0],
      geometry: box(1.6, 0.35, 0.7),
      materialId: MATERIAL_IDS.fabric,
    }),
    mesh({
      id: 'n_sofaBack001',
      name: '靠背',
      parentId: sofa.id,
      position: [0, 0.75, -0.3],
      geometry: box(1.6, 0.55, 0.18),
      materialId: MATERIAL_IDS.fabric,
    }),
    mesh({
      id: 'n_sofaArmL001',
      name: '左扶手',
      parentId: sofa.id,
      position: [-0.72, 0.5, 0],
      geometry: box(0.16, 0.5, 0.7),
      materialId: MATERIAL_IDS.fabric,
    }),
    mesh({
      id: 'n_sofaArmR001',
      name: '右扶手',
      parentId: sofa.id,
      position: [0.72, 0.5, 0],
      geometry: box(0.16, 0.5, 0.7),
      materialId: MATERIAL_IDS.fabric,
    }),
    mesh({
      id: 'n_coffeeTbl01',
      name: '茶几',
      position: [0, 0.16, 0.65],
      geometry: box(1, 0.32, 0.55),
      materialId: MATERIAL_IDS.wood,
    }),
    mesh({
      id: 'n_rug00000001',
      name: '地毯',
      position: [0, 0.006, 0.4],
      geometry: plane(2.4, 1.6),
      materialId: MATERIAL_IDS.fabric,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    mesh({
      id: 'n_lampPole001',
      name: '落地灯杆',
      position: [1.5, 0.75, -1.4],
      geometry: cylinder(0.02, 1.5),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_lampShade01',
      name: '落地灯罩',
      position: [1.5, 1.6, -1.4],
      geometry: cone(0.24, 0.3),
      materialId: MATERIAL_IDS.accent,
    }),
    directionalLight('n_roomlight01', '主光', [2.5, 4, 3], [0, 1, 0], 2),
  ]
}

/**
 * 生成项目类型对应的入门模板场景。
 * 返回完整 Scene v1，可直接用于工作台新建、访客本地编辑或服务端校验。
 */
export function createTemplateScene(code: string, options: CreateTemplateSceneOptions = {}): Scene {
  const base = createDefaultScene({
    projectType: code,
    camera: options.camera,
    now: options.now,
  })

  const nodes =
    code === 'appliance' ? applianceNodes() : code === 'interior' ? interiorNodes() : genericNodes()

  return {
    ...base,
    materials: templateMaterials(),
    nodes: [...base.nodes, ...nodes],
    editor: { ...base.editor, activeCameraId: CAMERA_ID },
  }
}

// —— B2：工业模板（单件检视台 / 齿轮箱爆炸 / 型材框架） ——

export type IndustrialTemplateVariant = 'inspection' | 'gearbox' | 'profile'

const INDUSTRIAL_MATERIAL_IDS = {
  steel: 'mat_indsteel0001',
  darkSteel: 'mat_inddark00001',
  brass: 'mat_indbrass0001',
  aluminum: 'mat_indalu000001',
} as const

function industrialMaterials(): Record<string, SceneMaterial> {
  return {
    [INDUSTRIAL_MATERIAL_IDS.steel]: material('精钢', {
      baseColor: '#c3c8cf',
      metalness: 0.88,
      roughness: 0.34,
    }),
    [INDUSTRIAL_MATERIAL_IDS.darkSteel]: material('发黑钢', {
      baseColor: '#2b2f35',
      metalness: 0.8,
      roughness: 0.46,
    }),
    [INDUSTRIAL_MATERIAL_IDS.brass]: material('黄铜', {
      baseColor: '#b08d57',
      metalness: 0.9,
      roughness: 0.3,
    }),
    [INDUSTRIAL_MATERIAL_IDS.aluminum]: material('阳极氧化铝', {
      baseColor: '#aeb5bd',
      metalness: 0.72,
      roughness: 0.42,
    }),
  }
}

/** M8×30 六角螺栓（场景单位：米）。 */
const M8_BOLT = {
  kind: 'procedural' as const,
  shape: 'threadedFastener' as const,
  partType: 'bolt' as const,
  headType: 'hex' as const,
  threadGrade: 'L1' as const,
  params: {
    diameter: 0.008,
    pitch: 0.00125,
    length: 0.03,
    threadLength: 0.022,
    radialSegments: 24,
    segmentsPerTurn: 8,
  },
}

function inspectionNodes(): SceneNode[] {
  const station = group('n_inspectstation', '检视台', [0, 0, 0])
  const nodes: SceneNode[] = [
    mesh({
      id: 'n_inspectturntab',
      name: '转台',
      parentId: station.id,
      position: [0, 0.002, 0],
      geometry: cylinder(0.035, 0.004),
      materialId: INDUSTRIAL_MATERIAL_IDS.darkSteel,
    }),
    mesh({
      id: 'n_inspecttablerim',
      name: '转台刻度环',
      parentId: station.id,
      position: [0, 0.0045, 0],
      geometry: torus(0.034, 0.0012),
      materialId: INDUSTRIAL_MATERIAL_IDS.brass,
    }),
    mesh({
      id: 'n_inspectbolt001',
      name: 'M8×30 六角螺栓',
      parentId: station.id,
      // 杆长 0.03 + 头高 0.0053，半高 0.01765，置于转台面 0.004 之上。
      position: [0, 0.02165, 0],
      geometry: M8_BOLT,
      materialId: INDUSTRIAL_MATERIAL_IDS.steel,
    }),
    mesh({
      id: 'n_inspectruler01',
      name: '尺寸参考尺',
      parentId: station.id,
      position: [0.062, 0.0012, 0],
      geometry: box(0.05, 0.0012, 0.006),
      materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
      castShadow: false,
    }),
  ]

  for (let index = 0; index < 6; index += 1) {
    nodes.push(
      mesh({
        id: `n_inspecttick${String(index).padStart(2, '0')}`,
        name: `标尺刻度 ${index * 10} mm`,
        parentId: station.id,
        position: [0.042 + index * 0.008, 0.0022, 0],
        geometry: box(0.0012, 0.0012, 0.008),
        materialId: INDUSTRIAL_MATERIAL_IDS.darkSteel,
        castShadow: false,
      }),
    )
  }

  return [station, ...nodes]
}

function gearPlaceholder(
  parentId: string,
  idPrefix: string,
  name: string,
  position: [number, number, number],
  radius: number,
  teeth: number,
  materialId: string,
): SceneNode[] {
  const hub = mesh({
    id: `${idPrefix}hub`,
    name: `${name} 轮毂`,
    parentId,
    position,
    geometry: cylinder(radius, 0.008),
    materialId,
  })
  const nodes: SceneNode[] = [hub]
  for (let index = 0; index < teeth; index += 1) {
    const angle = (index / teeth) * Math.PI * 2
    nodes.push(
      mesh({
        id: `${idPrefix}t${String(index).padStart(2, '0')}`,
        name: `${name} 齿 ${index + 1}`,
        parentId,
        position: [
          position[0] + Math.cos(angle) * radius * 0.92,
          position[1],
          position[2] + Math.sin(angle) * radius * 0.92,
        ],
        geometry: box(radius * 0.34, 0.008, radius * 0.2),
        materialId,
        rotation: rotationY((-angle * 180) / Math.PI),
      }),
    )
  }
  return nodes
}

function gearboxNodes(): SceneNode[] {
  const gearbox = group('n_gearbox000001', '齿轮箱（占位齿轮，B3 替换）', [0, 0, 0])
  const nodes: SceneNode[] = [
    mesh({
      id: 'n_gearboxshaft01',
      name: '输入轴',
      parentId: gearbox.id,
      position: [-0.07, 0.045, 0],
      geometry: cylinder(0.004, 0.2),
      materialId: INDUSTRIAL_MATERIAL_IDS.steel,
      rotation: rotationX(90),
    }),
    mesh({
      id: 'n_gearboxshaft02',
      name: '输出轴',
      parentId: gearbox.id,
      position: [0.08, 0.045, 0],
      geometry: cylinder(0.006, 0.3),
      materialId: INDUSTRIAL_MATERIAL_IDS.steel,
      rotation: rotationX(90),
    }),
    mesh({
      id: 'n_gearboxplate01',
      name: '底板',
      parentId: gearbox.id,
      position: [0, 0.005, 0],
      geometry: box(0.28, 0.01, 0.16),
      materialId: INDUSTRIAL_MATERIAL_IDS.darkSteel,
    }),
    mesh({
      id: 'n_gearboxcover01',
      name: '上盖',
      parentId: gearbox.id,
      position: [0, 0.11, 0],
      geometry: box(0.26, 0.008, 0.14),
      materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
    }),
  ]

  nodes.push(
    ...gearPlaceholder(
      gearbox.id,
      'n_gearA',
      '[占位] 高速齿轮',
      [-0.07, 0.045, 0],
      0.045,
      12,
      INDUSTRIAL_MATERIAL_IDS.brass,
    ),
    ...gearPlaceholder(
      gearbox.id,
      'n_gearB',
      '[占位] 中间齿轮',
      [0.02, 0.045, 0],
      0.032,
      9,
      INDUSTRIAL_MATERIAL_IDS.steel,
    ),
    ...gearPlaceholder(
      gearbox.id,
      'n_gearC',
      '[占位] 低速齿轮',
      [0.08, 0.045, 0],
      0.06,
      16,
      INDUSTRIAL_MATERIAL_IDS.darkSteel,
    ),
  )

  return [gearbox, ...nodes]
}

function profileNodes(): SceneNode[] {
  const frame = group('n_profileframe01', '型材框架（占位型材，B3 替换）', [0, 0, 0])
  const nodes: SceneNode[] = []
  const halfX = 0.18
  const halfZ = 0.12
  const lowY = 0.02
  const highY = 0.34
  const post = box(0.02, highY - lowY, 0.02)
  const railX = box(halfX * 2 + 0.02, 0.02, 0.02)
  const railZ = box(0.02, 0.02, halfZ * 2 + 0.02)

  const corners: Array<[number, number]> = [
    [-halfX, -halfZ],
    [halfX, -halfZ],
    [-halfX, halfZ],
    [halfX, halfZ],
  ]
  corners.forEach(([x, z], index) => {
    nodes.push(
      mesh({
        id: `n_profilepost0${index + 1}`,
        name: `立柱 ${index + 1}`,
        parentId: frame.id,
        position: [x, (lowY + highY) / 2, z],
        geometry: post,
        materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
      }),
    )
  })

  for (const y of [lowY, highY]) {
    const label = y === lowY ? '下' : '上'
    nodes.push(
      mesh({
        id: `n_profilerailx${label === '下' ? 'low' : 'top'}n`,
        name: `${label}横梁 北`,
        parentId: frame.id,
        position: [0, y, -halfZ],
        geometry: railX,
        materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
      }),
      mesh({
        id: `n_profilerailx${label === '下' ? 'low' : 'top'}s`,
        name: `${label}横梁 南`,
        parentId: frame.id,
        position: [0, y, halfZ],
        geometry: railX,
        materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
      }),
      mesh({
        id: `n_profilerailz${label === '下' ? 'low' : 'top'}w`,
        name: `${label}横梁 西`,
        parentId: frame.id,
        position: [-halfX, y, 0],
        geometry: railZ,
        materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
      }),
      mesh({
        id: `n_profilerailz${label === '下' ? 'low' : 'top'}e`,
        name: `${label}横梁 东`,
        parentId: frame.id,
        position: [halfX, y, 0],
        geometry: railZ,
        materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
      }),
    )
  }

  nodes.push(
    mesh({
      id: 'n_profileplate01',
      name: '安装板',
      parentId: frame.id,
      position: [0, 0.09, 0],
      geometry: box(halfX * 2 - 0.02, 0.006, halfZ * 2 - 0.02),
      materialId: INDUSTRIAL_MATERIAL_IDS.darkSteel,
    }),
  )

  return [frame, ...nodes]
}

function industrialNodes(variant: IndustrialTemplateVariant): SceneNode[] {
  if (variant === 'inspection') return inspectionNodes()
  if (variant === 'gearbox') return gearboxNodes()
  return profileNodes()
}

const INDUSTRIAL_CAMERAS: Record<IndustrialTemplateVariant, DefaultCameraInput> = {
  inspection: { position: [0.07, 0.05, 0.11], target: [0, 0.022, 0], fov: 32 },
  gearbox: { position: [0.28, 0.2, 0.32], target: [0, 0.05, 0], fov: 35 },
  profile: { position: [0.42, 0.3, 0.5], target: [0, 0.14, 0], fov: 38 },
}

const INDUSTRIAL_ENVIRONMENTS: Record<
  IndustrialTemplateVariant,
  {
    environmentId: string
    background: Scene['environment']['background']
    exposure: number
    toneMapping: Scene['environment']['toneMapping']
  }
> = {
  inspection: {
    environmentId: 'studio.inspection',
    background: { type: 'color', color: '#c9ccd1', from: '#c9ccd1', to: '#e4e6e9' },
    exposure: 1,
    toneMapping: 'Neutral',
  },
  gearbox: {
    environmentId: 'studio.darkmetal',
    background: { type: 'gradient', color: '#0b0c0e', from: '#0b0c0e', to: '#1b1e23' },
    exposure: 0.95,
    toneMapping: 'ACESFilmic',
  },
  profile: {
    environmentId: 'studio.workshop',
    background: { type: 'gradient', color: '#8fa4b8', from: '#8fa4b8', to: '#dfe7ee' },
    exposure: 1.1,
    toneMapping: 'AgX',
  },
}

/**
 * B2 工业模板：单件检视台 / 齿轮箱爆炸 / 型材框架。
 * 返回编辑器底稿（v2 结构 + procedural 几何），保存时由调用方 composeSceneV3。
 */
export function createIndustrialTemplateScene(
  variant: IndustrialTemplateVariant,
  options: CreateTemplateSceneOptions = {},
): Scene {
  const base = createDefaultScene({
    projectType: 'industrial',
    camera: options.camera ?? INDUSTRIAL_CAMERAS[variant],
    environment: INDUSTRIAL_ENVIRONMENTS[variant],
    now: options.now,
  })

  return {
    ...base,
    materials: industrialMaterials(),
    nodes: [...base.nodes, ...industrialNodes(variant)],
    editor: { ...base.editor, activeCameraId: CAMERA_ID },
  }
}
