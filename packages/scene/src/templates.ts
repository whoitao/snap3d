import { createDefaultMaterial, createDefaultScene, type DefaultCameraInput } from './defaults'
import type { LightSceneNode, MeshSceneNode, Scene, SceneMaterial, SceneNode } from './schema'
import { createEducationTemplateScene } from './templates-education'

/** 入门模板；未知 code 回退到通用展台。education 默认起点是地球自转。 */
export type TemplateSceneCode = 'generic' | 'appliance' | 'interior' | 'education'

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
  params: { radius, height, arcAngle: 360, radialSegments: 32 },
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
  // 教育教学有独立的多模板场景工厂，代码内置起点取默认的「地球自转」。
  if (code === 'education') return createEducationTemplateScene('earth', options)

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

/** B3：真实渐开线齿轮（场景单位：米），轴向 +Y，按需绕 X 旋转 90° 立起。 */
function involuteGear(options: {
  module: number
  teeth: number
  faceWidth: number
  bore: number
}): MeshSceneNode['geometry'] {
  return {
    kind: 'procedural',
    shape: 'involuteGear',
    params: {
      module: options.module,
      teeth: options.teeth,
      pressureAngle: 20,
      faceWidth: options.faceWidth,
      bore: options.bore,
      keywayWidth: 0,
      keywayDepth: 0,
      helixAngle: 0,
      samplesPerFlank: 8,
    },
  } as MeshSceneNode['geometry']
}

/** B3：真实型材截面（系列尺寸 + 长度，米）。 */
function extrusionMember(
  series: '2020' | '3030' | '4040',
  length: number,
): MeshSceneNode['geometry'] {
  const size = series === '2020' ? 0.02 : series === '3030' ? 0.03 : 0.04
  return {
    kind: 'procedural',
    shape: 'extrusionProfile',
    series,
    params: { size, length, capStart: 1, capEnd: 1 },
  } as MeshSceneNode['geometry']
}

/** 齿轮箱：M2 Z20 与 Z40 啮合（中心距 60 mm），配轴、轴承、箱座与箱盖。 */
function gearboxNodes(): SceneNode[] {
  const gearbox = group('n_gearbox000001', '齿轮箱', [0, 0, 0])
  const nodes: SceneNode[] = [
    mesh({
      id: 'n_gearboxbase01',
      name: '箱座',
      parentId: gearbox.id,
      position: [0, 0.005, 0],
      geometry: box(0.26, 0.01, 0.14),
      materialId: INDUSTRIAL_MATERIAL_IDS.darkSteel,
    }),
    mesh({
      id: 'n_gearboxgearA',
      name: '高速齿轮 M2 Z20',
      parentId: gearbox.id,
      position: [-0.03, 0.05, 0],
      geometry: involuteGear({ module: 0.002, teeth: 20, faceWidth: 0.008, bore: 0.008 }),
      materialId: INDUSTRIAL_MATERIAL_IDS.brass,
      rotation: rotationX(90),
    }),
    mesh({
      id: 'n_gearboxgearB',
      name: '低速齿轮 M2 Z40',
      parentId: gearbox.id,
      position: [0.03, 0.05, 0],
      geometry: involuteGear({ module: 0.002, teeth: 40, faceWidth: 0.008, bore: 0.01 }),
      materialId: INDUSTRIAL_MATERIAL_IDS.steel,
      rotation: rotationX(90),
    }),
    mesh({
      id: 'n_gearboxshaft01',
      name: '输入轴',
      parentId: gearbox.id,
      position: [-0.03, 0.05, 0],
      geometry: cylinder(0.004, 0.13),
      materialId: INDUSTRIAL_MATERIAL_IDS.steel,
      rotation: rotationX(90),
    }),
    mesh({
      id: 'n_gearboxshaft02',
      name: '输出轴',
      parentId: gearbox.id,
      position: [0.03, 0.05, 0],
      geometry: cylinder(0.006, 0.13),
      materialId: INDUSTRIAL_MATERIAL_IDS.steel,
      rotation: rotationX(90),
    }),
    mesh({
      id: 'n_gearboxbearing1',
      name: '输入轴承',
      parentId: gearbox.id,
      position: [-0.03, 0.05, 0.062],
      geometry: torus(0.009, 0.0028),
      materialId: INDUSTRIAL_MATERIAL_IDS.darkSteel,
    }),
    mesh({
      id: 'n_gearboxbearing2',
      name: '输出轴承',
      parentId: gearbox.id,
      position: [0.03, 0.05, 0.062],
      geometry: torus(0.012, 0.0032),
      materialId: INDUSTRIAL_MATERIAL_IDS.darkSteel,
    }),
    mesh({
      id: 'n_gearboxcover01',
      name: '箱盖（爆炸）',
      parentId: gearbox.id,
      position: [0, 0.11, 0],
      geometry: box(0.26, 0.008, 0.14),
      materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
    }),
  ]

  for (const [index, x] of [-0.1, 0.1].entries()) {
    for (const [inner, z] of [-0.05, 0.05].entries()) {
      nodes.push(
        mesh({
          id: `n_gearboxbolt${index}${inner}`,
          name: `箱盖螺栓 ${index * 2 + inner + 1}`,
          parentId: gearbox.id,
          position: [x, 0.118, z],
          geometry: M8_BOLT,
          materialId: INDUSTRIAL_MATERIAL_IDS.steel,
        }),
      )
    }
  }

  return [gearbox, ...nodes]
}

function profileNodes(): SceneNode[] {
  const frame = group('n_profileframe01', '型材框架', [0, 0, 0])
  const nodes: SceneNode[] = []
  const halfX = 0.19
  const halfZ = 0.13
  const lowY = 0.02
  const highY = 0.34
  const post = extrusionMember('2020', highY - lowY)
  const railX = extrusionMember('2020', halfX * 2 + 0.02)
  const railZ = extrusionMember('2020', halfZ * 2 + 0.02)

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
    const suffix = y === lowY ? 'low' : 'top'
    nodes.push(
      mesh({
        id: `n_profilerailx${suffix}n`,
        name: `${label}横梁 北`,
        parentId: frame.id,
        position: [0, y, -halfZ],
        geometry: railX,
        materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
        rotation: [0, 0, 0.7071068, 0.7071068],
      }),
      mesh({
        id: `n_profilerailx${suffix}s`,
        name: `${label}横梁 南`,
        parentId: frame.id,
        position: [0, y, halfZ],
        geometry: railX,
        materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
        rotation: [0, 0, 0.7071068, 0.7071068],
      }),
      mesh({
        id: `n_profilerailz${suffix}w`,
        name: `${label}横梁 西`,
        parentId: frame.id,
        position: [-halfX, y, 0],
        geometry: railZ,
        materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
        rotation: rotationX(90),
      }),
      mesh({
        id: `n_profilerailz${suffix}e`,
        name: `${label}横梁 东`,
        parentId: frame.id,
        position: [halfX, y, 0],
        geometry: railZ,
        materialId: INDUSTRIAL_MATERIAL_IDS.aluminum,
        rotation: rotationX(90),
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

// —— B3：家电与空间扩充模板 ——

export type ApplianceTemplateVariant = 'fridge' | 'washer' | 'kitchen'
export type InteriorTemplateVariant = 'living' | 'bedroom' | 'dining' | 'empty'

/** 洗衣机展台：前开门滚筒 + 控制条 + 底部踢脚。 */
function washerNodes(): SceneNode[] {
  const washer = group('n_washer000001', '洗衣机', [0, 0, 0])
  const nodes: SceneNode[] = [
    mesh({
      id: 'n_washerbody01',
      name: '箱体',
      parentId: washer.id,
      position: [0, 0.44, 0],
      geometry: box(0.6, 0.82, 0.6),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_washerpanel1',
      name: '控制面板',
      parentId: washer.id,
      position: [0, 0.79, 0.305],
      geometry: box(0.56, 0.12, 0.02),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_washerdial1',
      name: '程序旋钮',
      parentId: washer.id,
      position: [0.18, 0.79, 0.322],
      geometry: cylinder(0.03, 0.02),
      materialId: MATERIAL_IDS.metal,
      rotation: rotationX(90),
    }),
    mesh({
      id: 'n_washerdoor1',
      name: '门圈',
      parentId: washer.id,
      position: [0, 0.42, 0.315],
      geometry: torus(0.21, 0.025),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_washerglass',
      name: '门玻璃',
      parentId: washer.id,
      position: [0, 0.42, 0.308],
      geometry: cylinder(0.17, 0.02),
      materialId: MATERIAL_IDS.accent,
      rotation: rotationX(90),
    }),
    mesh({
      id: 'n_washerplint1',
      name: '踢脚',
      parentId: washer.id,
      position: [0, 0.015, 0],
      geometry: box(0.56, 0.03, 0.56),
      materialId: MATERIAL_IDS.dark,
    }),
    directionalLight('n_washerlight', '主光', [1.6, 2.4, 2.2], [0, 0.45, 0], 2.1),
  ]
  return [washer, ...nodes]
}

/** 厨房嵌入式展台：地柜 + 台面 + 吊柜 + 油烟机 + 灶具。 */
function kitchenNodes(): SceneNode[] {
  const kitchen = group('n_kitchen00001', '嵌入式厨房', [0, 0, 0])
  const nodes: SceneNode[] = [
    mesh({
      id: 'n_kitchcarcass1',
      name: '地柜柜体',
      parentId: kitchen.id,
      position: [0, 0.44, 0],
      geometry: box(1.6, 0.86, 0.6),
      materialId: MATERIAL_IDS.wood,
    }),
    mesh({
      id: 'n_kitchdoorL001',
      name: '左柜门',
      parentId: kitchen.id,
      position: [-0.4, 0.44, 0.31],
      geometry: box(0.76, 0.8, 0.03),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_kitchdoorR001',
      name: '右柜门',
      parentId: kitchen.id,
      position: [0.4, 0.44, 0.31],
      geometry: box(0.76, 0.8, 0.03),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_kitchhandleL1',
      name: '左拉手',
      parentId: kitchen.id,
      position: [-0.06, 0.78, 0.335],
      geometry: box(0.3, 0.02, 0.02),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_kitchhandleR1',
      name: '右拉手',
      parentId: kitchen.id,
      position: [0.06, 0.78, 0.335],
      geometry: box(0.3, 0.02, 0.02),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_kitchcounter1',
      name: '台面',
      parentId: kitchen.id,
      position: [0, 0.885, 0.01],
      geometry: box(1.7, 0.04, 0.64),
      materialId: MATERIAL_IDS.default,
    }),
    mesh({
      id: 'n_kitchcooktop1',
      name: '灶具面板',
      parentId: kitchen.id,
      position: [0, 0.91, 0],
      geometry: box(0.6, 0.012, 0.5),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_kitchburner1',
      name: '灶眼 1',
      parentId: kitchen.id,
      position: [-0.14, 0.92, -0.1],
      geometry: cylinder(0.075, 0.012),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_kitchburner2',
      name: '灶眼 2',
      parentId: kitchen.id,
      position: [0.14, 0.92, 0.1],
      geometry: cylinder(0.075, 0.012),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_kitchwallcab1',
      name: '吊柜柜体',
      parentId: kitchen.id,
      position: [0.45, 2.05, -0.15],
      geometry: box(0.7, 0.7, 0.35),
      materialId: MATERIAL_IDS.wood,
    }),
    mesh({
      id: 'n_kitchwallcab2',
      name: '吊柜门',
      parentId: kitchen.id,
      position: [0.45, 2.05, 0.03],
      geometry: box(0.66, 0.66, 0.02),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_kitchhood001',
      name: '油烟机罩',
      parentId: kitchen.id,
      position: [-0.45, 1.85, -0.1],
      geometry: box(0.7, 0.18, 0.45),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_kitchchimney',
      name: '烟道',
      parentId: kitchen.id,
      position: [-0.45, 2.3, -0.2],
      geometry: box(0.24, 0.7, 0.24),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_kitchspalsh1',
      name: '防溅板',
      parentId: kitchen.id,
      position: [0, 1.05, -0.29],
      geometry: box(1.6, 0.5, 0.02),
      materialId: MATERIAL_IDS.default,
    }),
    directionalLight('n_kitchlight01', '主光', [2.2, 3, 2.6], [0, 1, 0], 2.2),
  ]
  return [kitchen, ...nodes]
}

/** 卧室模板：床、床头柜、衣柜与地毯。 */
function bedroomNodes(): SceneNode[] {
  const bed = group('n_bed000000001', '双人床', [0, 0, -0.7])
  const wardrobe = group('n_wardrobe0001', '衣柜', [-1.7, 0, -1.55])

  return [
    mesh({
      id: 'n_bedroomfloor',
      name: '地面',
      position: [0, 0, 0],
      geometry: plane(5, 4),
      materialId: MATERIAL_IDS.wood,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    mesh({
      id: 'n_bedroomwallB',
      name: '后墙',
      position: [0, 1.3, -2],
      geometry: box(5, 2.6, 0.08),
      materialId: MATERIAL_IDS.default,
      castShadow: false,
    }),
    mesh({
      id: 'n_bedroomwallL',
      name: '左墙',
      position: [-2.5, 1.3, 0],
      geometry: box(0.08, 2.6, 4),
      materialId: MATERIAL_IDS.default,
      castShadow: false,
    }),
    bed,
    mesh({
      id: 'n_bedframe0001',
      name: '床架',
      parentId: bed.id,
      position: [0, 0.2, 0],
      geometry: box(1.6, 0.4, 2),
      materialId: MATERIAL_IDS.wood,
    }),
    mesh({
      id: 'n_bedmattress1',
      name: '床垫',
      parentId: bed.id,
      position: [0, 0.5, 0],
      geometry: box(1.55, 0.24, 1.95),
      materialId: MATERIAL_IDS.default,
    }),
    mesh({
      id: 'n_bedduvet0001',
      name: '被子',
      parentId: bed.id,
      position: [0, 0.64, 0.18],
      geometry: box(1.6, 0.1, 1.4),
      materialId: MATERIAL_IDS.fabric,
    }),
    mesh({
      id: 'n_bedpillowA01',
      name: '枕头 1',
      parentId: bed.id,
      position: [-0.36, 0.68, -0.68],
      geometry: box(0.62, 0.14, 0.36),
      materialId: MATERIAL_IDS.default,
    }),
    mesh({
      id: 'n_bedpillowB01',
      name: '枕头 2',
      parentId: bed.id,
      position: [0.36, 0.68, -0.68],
      geometry: box(0.62, 0.14, 0.36),
      materialId: MATERIAL_IDS.default,
    }),
    mesh({
      id: 'n_bedheadboard',
      name: '床头板',
      parentId: bed.id,
      position: [0, 0.7, -1.03],
      geometry: box(1.7, 0.9, 0.08),
      materialId: MATERIAL_IDS.wood,
    }),
    mesh({
      id: 'n_bednightstd1',
      name: '床头柜',
      position: [1.1, 0.25, -1.2],
      geometry: box(0.45, 0.5, 0.4),
      materialId: MATERIAL_IDS.wood,
    }),
    mesh({
      id: 'n_bedlampbase1',
      name: '台灯底座',
      position: [1.1, 0.56, -1.2],
      geometry: cylinder(0.09, 0.04),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_bedlampshade',
      name: '台灯罩',
      position: [1.1, 0.72, -1.2],
      geometry: cone(0.16, 0.2),
      materialId: MATERIAL_IDS.accent,
    }),
    wardrobe,
    mesh({
      id: 'n_wardrobeBody1',
      name: '衣柜柜体',
      parentId: wardrobe.id,
      position: [0, 1, 0],
      geometry: box(1.2, 2, 0.6),
      materialId: MATERIAL_IDS.wood,
    }),
    mesh({
      id: 'n_wardrobeDoor1',
      name: '衣柜门',
      parentId: wardrobe.id,
      position: [0, 1, 0.31],
      geometry: box(1.16, 1.96, 0.03),
      materialId: MATERIAL_IDS.metal,
    }),
    mesh({
      id: 'n_bedroomrug01',
      name: '地毯',
      position: [0, 0.006, 0.2],
      geometry: plane(2.6, 1.8),
      materialId: MATERIAL_IDS.fabric,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    directionalLight('n_bedroomlight', '主光', [2.6, 4, 3.2], [0, 1, 0], 2),
  ]
}

/** 餐厨模板：餐桌四椅、吊灯与边柜。 */
function diningNodes(): SceneNode[] {
  const table = group('n_diningtable1', '餐桌', [0, 0, -0.4])
  const nodes: SceneNode[] = [
    mesh({
      id: 'n_diningfloor1',
      name: '地面',
      position: [0, 0, 0],
      geometry: plane(5, 4),
      materialId: MATERIAL_IDS.wood,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    mesh({
      id: 'n_diningwallB1',
      name: '后墙',
      position: [0, 1.3, -2],
      geometry: box(5, 2.6, 0.08),
      materialId: MATERIAL_IDS.default,
      castShadow: false,
    }),
    mesh({
      id: 'n_diningwallL1',
      name: '左墙',
      position: [-2.5, 1.3, 0],
      geometry: box(0.08, 2.6, 4),
      materialId: MATERIAL_IDS.default,
      castShadow: false,
    }),
    table,
    mesh({
      id: 'n_diningtop001',
      name: '桌面',
      parentId: table.id,
      position: [0, 0.74, 0],
      geometry: box(1.8, 0.06, 0.9),
      materialId: MATERIAL_IDS.wood,
    }),
    mesh({
      id: 'n_dininglegA01',
      name: '桌腿 1',
      parentId: table.id,
      position: [-0.8, 0.36, -0.36],
      geometry: box(0.06, 0.72, 0.06),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_dininglegB01',
      name: '桌腿 2',
      parentId: table.id,
      position: [0.8, 0.36, -0.36],
      geometry: box(0.06, 0.72, 0.06),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_dininglegC01',
      name: '桌腿 3',
      parentId: table.id,
      position: [-0.8, 0.36, 0.36],
      geometry: box(0.06, 0.72, 0.06),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_dininglegD01',
      name: '桌腿 4',
      parentId: table.id,
      position: [0.8, 0.36, 0.36],
      geometry: box(0.06, 0.72, 0.06),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_diningpendant',
      name: '吊灯',
      position: [0, 1.85, -0.4],
      geometry: cone(0.3, 0.24),
      materialId: MATERIAL_IDS.accent,
    }),
    mesh({
      id: 'n_diningcord001',
      name: '吊线',
      position: [0, 2.2, -0.4],
      geometry: cylinder(0.004, 0.5),
      materialId: MATERIAL_IDS.dark,
    }),
    mesh({
      id: 'n_diningsidebd1',
      name: '边柜',
      position: [1.85, 0.4, -1.6],
      geometry: box(1, 0.8, 0.4),
      materialId: MATERIAL_IDS.wood,
    }),
    mesh({
      id: 'n_diningrug001',
      name: '地毯',
      position: [0, 0.006, -0.4],
      geometry: plane(2.8, 2),
      materialId: MATERIAL_IDS.fabric,
      rotation: rotationX(-90),
      castShadow: false,
    }),
  ]

  const chairOffsets: Array<[number, number, number]> = [
    [-0.5, 0, 0.75],
    [0.5, 0, 0.75],
    [-0.5, 0, -1.55],
    [0.5, 0, -1.55],
  ]
  chairOffsets.forEach(([x, , z], index) => {
    nodes.push(
      mesh({
        id: `n_diningseat0${index + 1}`,
        name: `餐椅 ${index + 1} 座面`,
        position: [x, 0.45, z],
        geometry: box(0.44, 0.05, 0.44),
        materialId: MATERIAL_IDS.wood,
      }),
      mesh({
        id: `n_diningback0${index + 1}`,
        name: `餐椅 ${index + 1} 靠背`,
        position: [x, 0.72, z + (z > 0 ? 0.19 : -0.19)],
        geometry: box(0.44, 0.5, 0.05),
        materialId: MATERIAL_IDS.wood,
      }),
      mesh({
        id: `n_dininglegs0${index + 1}`,
        name: `餐椅 ${index + 1} 腿架`,
        position: [x, 0.22, z],
        geometry: box(0.38, 0.44, 0.38),
        materialId: MATERIAL_IDS.dark,
      }),
    )
  })

  nodes.push(directionalLight('n_dininglight1', '主光', [2.4, 4, 3], [0, 1, 0], 2))
  return nodes
}

/** 空房模板：三面墙 + 地面 + 灯具，便于用户从零布置。 */
function emptyNodes(): SceneNode[] {
  return [
    mesh({
      id: 'n_emptyfloor01',
      name: '地面',
      position: [0, 0, 0],
      geometry: plane(5, 4),
      materialId: MATERIAL_IDS.wood,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    mesh({
      id: 'n_emptywallB01',
      name: '后墙',
      position: [0, 1.3, -2],
      geometry: box(5, 2.6, 0.08),
      materialId: MATERIAL_IDS.default,
      castShadow: false,
    }),
    mesh({
      id: 'n_emptywallL01',
      name: '左墙',
      position: [-2.5, 1.3, 0],
      geometry: box(0.08, 2.6, 4),
      materialId: MATERIAL_IDS.default,
      castShadow: false,
    }),
    mesh({
      id: 'n_emptywallR01',
      name: '右墙',
      position: [2.5, 1.3, 0],
      geometry: box(0.08, 2.6, 4),
      materialId: MATERIAL_IDS.default,
      castShadow: false,
    }),
    mesh({
      id: 'n_emptybaseBB1',
      name: '后踢脚线',
      position: [0, 0.06, -1.94],
      geometry: box(5, 0.12, 0.02),
      materialId: MATERIAL_IDS.dark,
      castShadow: false,
    }),
    mesh({
      id: 'n_emptybaseL01',
      name: '左踢脚线',
      position: [-2.44, 0.06, 0],
      geometry: box(0.02, 0.12, 4),
      materialId: MATERIAL_IDS.dark,
      castShadow: false,
    }),
    mesh({
      id: 'n_emptybaseR01',
      name: '右踢脚线',
      position: [2.44, 0.06, 0],
      geometry: box(0.02, 0.12, 4),
      materialId: MATERIAL_IDS.dark,
      castShadow: false,
    }),
    mesh({
      id: 'n_emptyceiling1',
      name: '吸顶灯',
      position: [0, 2.45, 0],
      geometry: cylinder(0.25, 0.06),
      materialId: MATERIAL_IDS.accent,
    }),
    directionalLight('n_emptylight01', '主光', [2.5, 4, 3], [0, 1, 0], 2),
  ]
}

const APPLIANCE_CAMERAS: Record<ApplianceTemplateVariant, DefaultCameraInput | null> = {
  fridge: null,
  washer: { position: [1.2, 0.9, 1.7], target: [0, 0.45, 0], fov: 35 },
  kitchen: { position: [2, 1.5, 2.4], target: [0, 1, 0], fov: 38 },
}

const INTERIOR_CAMERAS: Record<InteriorTemplateVariant, DefaultCameraInput | null> = {
  living: null,
  bedroom: { position: [3.6, 2.3, 4.4], target: [0, 0.8, -0.4], fov: 45 },
  dining: { position: [3.8, 2.4, 4.6], target: [0, 0.8, -0.4], fov: 45 },
  empty: { position: [4.2, 2.6, 5], target: [0, 1, 0], fov: 46 },
}

/**
 * B3 家电模板：冰箱（B1 原稿）/ 洗衣机 / 嵌入式厨房。
 */
export function createApplianceTemplateScene(
  variant: ApplianceTemplateVariant,
  options: CreateTemplateSceneOptions = {},
): Scene {
  const camera = APPLIANCE_CAMERAS[variant]
  const base = createDefaultScene({
    projectType: 'appliance',
    ...(camera ? { camera } : {}),
    now: options.now,
  })
  const nodes =
    variant === 'washer' ? washerNodes() : variant === 'kitchen' ? kitchenNodes() : applianceNodes()

  return {
    ...base,
    materials: templateMaterials(),
    nodes: [...base.nodes, ...nodes],
    editor: { ...base.editor, activeCameraId: CAMERA_ID },
  }
}

/**
 * B3 空间模板：客厅（B1 原稿）/ 卧室 / 餐厨 / 空房。
 */
export function createInteriorTemplateScene(
  variant: InteriorTemplateVariant,
  options: CreateTemplateSceneOptions = {},
): Scene {
  const camera = INTERIOR_CAMERAS[variant]
  const base = createDefaultScene({
    projectType: 'interior',
    ...(camera ? { camera } : {}),
    now: options.now,
  })
  const nodes =
    variant === 'bedroom'
      ? bedroomNodes()
      : variant === 'dining'
        ? diningNodes()
        : variant === 'empty'
          ? emptyNodes()
          : interiorNodes()

  return {
    ...base,
    materials: templateMaterials(),
    nodes: [...base.nodes, ...nodes],
    editor: { ...base.editor, activeCameraId: CAMERA_ID },
  }
}
