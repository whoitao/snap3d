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
    name,
    sourceMaterialId: null,
    baseColor: '#c9ced6',
    metalness: 0.1,
    roughness: 0.6,
    opacity: 1,
    emissive: '#000000',
    emissiveIntensity: 0,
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
