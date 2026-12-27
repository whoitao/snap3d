import { createDefaultMaterial, createDefaultScene, type DefaultCameraInput } from './defaults'
import type { LightSceneNode, MeshSceneNode, Scene, SceneMaterial, SceneNode } from './schema'
import type { SceneAnimation, SceneAnimationTrack } from './schema-v3'

/**
 * 教育教学模板（v3）
 * ==================
 *
 * 五个学科起点：原子结构 / 阿氏圆 / 电路 / 地球自转 / DNA 双螺旋。
 * 场景单位固定为米（与全局契约一致），教育教学类型在显示层换算成 cm；
 * 模板里的尺寸按“桌面教具”量级（0.1–1 m），方便直接观察。
 *
 * 动画只在 v3 顶层 `animation` 字段：地球自转、DNA 整体旋转、原子电子层
 * 公转与电路灯泡呼吸都写成循环轨道；GLB / MP4 导出复用同一套采样。
 */
export type EducationTemplateKind = 'atom' | 'apollonius' | 'circuit' | 'earth' | 'dna'

export interface CreateEducationTemplateOptions {
  camera?: DefaultCameraInput
  now?: Date
}

const CAMERA_ID = 'cam_main0000000'

const MATERIAL_IDS = {
  proton: 'mat_eduproton01',
  neutron: 'mat_eduneutron1',
  electron: 'mat_eduelectrn1',
  orbit: 'mat_eduorbit01',
  battery: 'mat_edubattery1',
  bulb: 'mat_edubulb0001',
  wire: 'mat_eduwire0001',
  switch: 'mat_eduswitch01',
  board: 'mat_eduboard001',
  earth: 'mat_eduearth001',
  land: 'mat_eduland0001',
  axis: 'mat_eduaxis0001',
  equator: 'mat_eduequator1',
  dnaBackbone: 'mat_edudnaback1',
  dnaAT: 'mat_edudnaat001',
  dnaTA: 'mat_edudnata001',
  dnaGC: 'mat_edudnagc001',
  dnaCG: 'mat_edudnacg001',
  point: 'mat_edupoint001',
  line: 'mat_eduline0001',
  locus: 'mat_edulocus001',
  ground: 'mat_eduground01',
} as const

function material(name: string, params: Partial<SceneMaterial>): SceneMaterial {
  return { ...createDefaultMaterial(), name, ...params }
}

/** 教育配色：核子红灰、电子蓝、导线铜、地球蓝绿、DNA 四色碱基。 */
function educationMaterials(): Record<string, SceneMaterial> {
  return {
    [MATERIAL_IDS.proton]: material('质子', { baseColor: '#e2574c', roughness: 0.42 }),
    [MATERIAL_IDS.neutron]: material('中子', { baseColor: '#9aa5b1', roughness: 0.5 }),
    [MATERIAL_IDS.electron]: material('电子', {
      baseColor: '#42a5f5',
      roughness: 0.28,
      emissive: '#1565c0',
      emissiveIntensity: 0.35,
    }),
    [MATERIAL_IDS.orbit]: material('电子层', {
      baseColor: '#90caf9',
      roughness: 0.4,
      opacity: 0.55,
      emissive: '#64b5f6',
      emissiveIntensity: 0.2,
    }),
    [MATERIAL_IDS.battery]: material('电池外壳', { baseColor: '#f9a825', roughness: 0.45 }),
    [MATERIAL_IDS.bulb]: material('灯泡', {
      baseColor: '#fff6cc',
      roughness: 0.18,
      emissive: '#ffd95e',
      emissiveIntensity: 1.6,
    }),
    [MATERIAL_IDS.wire]: material('导线', {
      baseColor: '#b87333',
      metalness: 0.8,
      roughness: 0.35,
    }),
    [MATERIAL_IDS.switch]: material('开关', { baseColor: '#546e7a', roughness: 0.5 }),
    [MATERIAL_IDS.board]: material('实验底板', { baseColor: '#2e7d32', roughness: 0.8 }),
    [MATERIAL_IDS.earth]: material('地球', { baseColor: '#1e88e5', roughness: 0.55 }),
    [MATERIAL_IDS.land]: material('陆地', { baseColor: '#43a047', roughness: 0.7 }),
    [MATERIAL_IDS.axis]: material('地轴', { baseColor: '#eceff1', metalness: 0.3, roughness: 0.4 }),
    [MATERIAL_IDS.equator]: material('赤道', {
      baseColor: '#ef5350',
      emissive: '#c62828',
      emissiveIntensity: 0.25,
      roughness: 0.4,
    }),
    [MATERIAL_IDS.dnaBackbone]: material('螺旋骨架', { baseColor: '#8e24aa', roughness: 0.4 }),
    [MATERIAL_IDS.dnaAT]: material('碱基 A', { baseColor: '#ef5350', roughness: 0.45 }),
    [MATERIAL_IDS.dnaTA]: material('碱基 T', { baseColor: '#ffb300', roughness: 0.45 }),
    [MATERIAL_IDS.dnaGC]: material('碱基 G', { baseColor: '#26a69a', roughness: 0.45 }),
    [MATERIAL_IDS.dnaCG]: material('碱基 C', { baseColor: '#42a5f5', roughness: 0.45 }),
    [MATERIAL_IDS.point]: material('定点', { baseColor: '#e53935', roughness: 0.4 }),
    [MATERIAL_IDS.line]: material('辅助线', { baseColor: '#1e88e5', roughness: 0.5 }),
    [MATERIAL_IDS.locus]: material('轨迹圆', {
      baseColor: '#43a047',
      emissive: '#2e7d32',
      emissiveIntensity: 0.2,
      roughness: 0.45,
    }),
    [MATERIAL_IDS.ground]: material('参考面', { baseColor: '#cfd8dc', roughness: 0.92 }),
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

const sphere = (radius: number, widthSegments = 24, heightSegments = 12) => ({
  kind: 'primitive' as const,
  shape: 'sphere' as const,
  params: { radius, widthSegments, heightSegments },
})

const cylinder = (radius: number, height: number, radialSegments = 24) => ({
  kind: 'primitive' as const,
  shape: 'cylinder' as const,
  params: { radiusTop: radius, radiusBottom: radius, height, radialSegments },
})

const cone = (radius: number, height: number) => ({
  kind: 'primitive' as const,
  shape: 'cone' as const,
  params: { radius, height, arcAngle: 360, radialSegments: 24 },
})

const torus = (radius: number, tube: number, radialSegments = 16, tubularSegments = 64) => ({
  kind: 'primitive' as const,
  shape: 'torus' as const,
  params: { radius, tube, radialSegments, tubularSegments },
})

type Quat = [number, number, number, number]

function rotationX(degrees: number): Quat {
  const half = (degrees * Math.PI) / 360
  return [Math.sin(half), 0, 0, Math.cos(half)]
}

function rotationY(degrees: number): Quat {
  const half = (degrees * Math.PI) / 360
  return [0, Math.sin(half), 0, Math.cos(half)]
}

function rotationZ(degrees: number): Quat {
  const half = (degrees * Math.PI) / 360
  return [0, 0, Math.sin(half), Math.cos(half)]
}

/** 把默认沿 +Y 的圆柱旋到任意方向的最小旋转。 */
function quaternionFromY(direction: [number, number, number]): Quat {
  const [x, y, z] = direction
  const length = Math.hypot(x, y, z)
  if (length < 1e-9) return [0, 0, 0, 1]
  const dx = x / length
  const dy = y / length
  const dz = z / length
  // cross((0,1,0), d) = (dz, 0, -dx)；w = 1 + dot。
  const w = 1 + dy
  const norm = Math.hypot(dz, dx, w)
  if (norm < 1e-9) return rotationX(180)
  return [dz / norm, 0, -dx / norm, w / norm]
}

interface MeshInput {
  id: string
  name: string
  parentId?: string | null
  position: [number, number, number]
  geometry: MeshSceneNode['geometry']
  materialId: string
  rotation?: Quat
  scale?: [number, number, number]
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
      scale: input.scale ?? [1, 1, 1],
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
  parentId: string | null = null,
  rotation: Quat = [0, 0, 0, 1],
): SceneNode {
  return {
    id,
    type: 'group',
    name,
    parentId,
    transform: { position, rotation, scale: [1, 1, 1] },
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
  const node: LightSceneNode = {
    id,
    type: 'light',
    name,
    parentId: null,
    transform: { position, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    light: { kind: 'directional', color: '#ffffff', intensity, target, castShadow: true },
    visible: true,
    locked: false,
  }
  return node
}

/** 两点之间的圆柱：用于导线、辅助线段。 */
function segment(
  id: string,
  name: string,
  from: [number, number, number],
  to: [number, number, number],
  radius: number,
  materialId: string,
  parentId: string | null = null,
): MeshSceneNode {
  const direction: [number, number, number] = [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
  const length = Math.hypot(...direction)
  return mesh({
    id,
    name,
    parentId,
    position: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2],
    geometry: cylinder(radius, length, 16),
    materialId,
    rotation: quaternionFromY(direction),
  })
}

/** 绕 Y 轴的匀速旋转轨道；每 45° 一个关键帧，避免四元数插值走近路。 */
function spinTrack(nodeId: string, duration: number, turns = 1): SceneAnimationTrack {
  const steps = Math.max(8, Math.ceil(8 * turns))
  const keyframes = Array.from({ length: steps + 1 }, (_, index) => {
    const degrees = (360 * turns * index) / steps
    return {
      time: Number(((duration * index) / steps).toFixed(4)),
      value: [...rotationY(degrees)] as number[],
    }
  })
  return { nodeId, property: 'rotation', keyframes }
}

function scaleTrack(
  nodeId: string,
  duration: number,
  from: [number, number, number],
  to: [number, number, number],
): SceneAnimationTrack {
  return {
    nodeId,
    property: 'scale',
    keyframes: [
      { time: 0, value: [...from] },
      { time: duration / 2, value: [...to] },
      { time: duration, value: [...from] },
    ],
  }
}

function animation(duration: number, tracks: SceneAnimationTrack[]): SceneAnimation {
  return { duration, loop: true, tracks }
}

// —— 1. 原子结构 ——

const ATOM_CENTER: [number, number, number] = [0, 0.62, 0]
const ATOM_NUCLEONS = 12

function atomNodes(): SceneNode[] {
  const nodes: SceneNode[] = []
  const nucleus = group('n_atomnucleus', '原子核', ATOM_CENTER)
  nodes.push(nucleus)

  for (let index = 0; index < ATOM_NUCLEONS; index += 1) {
    const angle = (index / ATOM_NUCLEONS) * Math.PI * 2
    const ring = index % 2 === 0 ? 0.075 : 0.045
    const y = index % 3 === 0 ? 0.032 : -0.028
    nodes.push(
      mesh({
        id: `n_atomp${String(index).padStart(4, '0')}`,
        name: index % 2 === 0 ? `质子 ${index / 2 + 1}` : `中子 ${(index - 1) / 2 + 1}`,
        parentId: nucleus.id,
        position: [Math.cos(angle) * ring, y, Math.sin(angle) * ring],
        geometry: sphere(0.052, 20, 12),
        materialId: index % 2 === 0 ? MATERIAL_IDS.proton : MATERIAL_IDS.neutron,
      }),
    )
  }

  // 三条电子层轨道：同一圆心、不同倾角，示意 K/L/M 层。
  const orbits: Array<{ id: string; name: string; radius: number; tilt: number }> = [
    { id: 'n_atomring0001', name: 'K 电子层', radius: 0.3, tilt: 0 },
    { id: 'n_atomring0002', name: 'L 电子层', radius: 0.46, tilt: 60 },
    { id: 'n_atomring0003', name: 'M 电子层', radius: 0.62, tilt: 120 },
  ]
  for (const orbit of orbits) {
    nodes.push(
      mesh({
        id: orbit.id,
        name: orbit.name,
        position: ATOM_CENTER,
        geometry: torus(orbit.radius, 0.005, 8, 96),
        materialId: MATERIAL_IDS.orbit,
        rotation: rotationX(orbit.tilt),
        castShadow: false,
      }),
    )
  }

  // 两个自转枢轴带动电子沿轨道公转。
  const pivots = [
    group('n_atompivot01', 'K 层公转', ATOM_CENTER),
    group('n_atompivot02', 'L 层公转', ATOM_CENTER, null, rotationX(60)),
  ]
  nodes.push(...pivots)

  const electrons: Array<{
    id: string
    name: string
    pivot: string
    radius: number
    angle: number
  }> = [
    { id: 'n_atomelectr0', name: '电子 1', pivot: pivots[0]!.id, radius: 0.3, angle: 0 },
    { id: 'n_atomelectr1', name: '电子 2', pivot: pivots[0]!.id, radius: 0.3, angle: 180 },
    { id: 'n_atomelectr2', name: '电子 3', pivot: pivots[1]!.id, radius: 0.46, angle: 0 },
    { id: 'n_atomelectr3', name: '电子 4', pivot: pivots[1]!.id, radius: 0.46, angle: 90 },
    { id: 'n_atomelectr4', name: '电子 5', pivot: pivots[1]!.id, radius: 0.46, angle: 180 },
    { id: 'n_atomelectr5', name: '电子 6', pivot: pivots[1]!.id, radius: 0.46, angle: 270 },
  ]
  for (const electron of electrons) {
    const radians = (electron.angle * Math.PI) / 180
    nodes.push(
      mesh({
        id: electron.id,
        name: electron.name,
        parentId: electron.pivot,
        position: [Math.cos(radians) * electron.radius, 0, Math.sin(radians) * electron.radius],
        geometry: sphere(0.036, 16, 12),
        materialId: MATERIAL_IDS.electron,
      }),
    )
  }

  nodes.push(
    mesh({
      id: 'n_atomground01',
      name: '参考地面',
      position: [0, 0, 0],
      geometry: plane(3, 3),
      materialId: MATERIAL_IDS.ground,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    directionalLight('n_atomlight001', '主光', [2.4, 3.4, 2.8], [0, 0.6, 0], 2.4),
  )
  return nodes
}

// —— 2. 阿氏圆 ——

const APOLLO_A: [number, number, number] = [-0.3, 0.07, 0]
const APOLLO_B: [number, number, number] = [0.3, 0.07, 0]
const APOLLO_CENTER: [number, number, number] = [0.5, 0.07, 0]
const APOLLO_RADIUS = 0.4

function apolloniusNodes(): SceneNode[] {
  const nodes: SceneNode[] = [
    mesh({
      id: 'n_apolloplane01',
      name: '作图平面',
      position: [0, 0, 0],
      geometry: plane(2.4, 1.8),
      materialId: MATERIAL_IDS.ground,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    mesh({
      id: 'n_apollocircle1',
      name: '阿氏圆轨迹',
      position: APOLLO_CENTER,
      geometry: torus(APOLLO_RADIUS, 0.008, 12, 96),
      materialId: MATERIAL_IDS.locus,
      rotation: rotationX(90),
      castShadow: false,
    }),
    mesh({
      id: 'n_apollopointA',
      name: '定点 A',
      position: APOLLO_A,
      geometry: sphere(0.055, 20, 14),
      materialId: MATERIAL_IDS.point,
    }),
    mesh({
      id: 'n_apollopointB',
      name: '定点 B',
      position: APOLLO_B,
      geometry: sphere(0.055, 20, 14),
      materialId: MATERIAL_IDS.point,
    }),
  ]

  // 轨迹上两个样本点：P(0°) 与 Q(180°)，用线段示意 PA、PB 的 2:1 关系。
  const samples: Array<{ key: string; name: string; angle: number }> = [
    { key: 'P', name: '动点 P', angle: 0 },
    { key: 'Q', name: '动点 Q', angle: 180 },
  ]
  for (const sample of samples) {
    const radians = (sample.angle * Math.PI) / 180
    const point: [number, number, number] = [
      APOLLO_CENTER[0] + Math.cos(radians) * APOLLO_RADIUS,
      APOLLO_A[1],
      APOLLO_CENTER[2] + Math.sin(radians) * APOLLO_RADIUS,
    ]
    nodes.push(
      mesh({
        id: `n_apollopoint${sample.key}`,
        name: sample.name,
        position: point,
        geometry: sphere(0.03, 16, 12),
        materialId: MATERIAL_IDS.electron,
      }),
      segment(
        `n_apollosegA${sample.key}`,
        `${sample.name} 到 A`,
        APOLLO_A,
        point,
        0.006,
        MATERIAL_IDS.line,
      ),
      segment(
        `n_apollosegB${sample.key}`,
        `${sample.name} 到 B`,
        APOLLO_B,
        point,
        0.006,
        MATERIAL_IDS.line,
      ),
    )
  }

  nodes.push(directionalLight('n_apollolight1', '主光', [1.6, 2.6, 2.2], [0, 0.1, 0], 2))
  return nodes
}

// —— 3. 电路 ——

function circuitNodes(): SceneNode[] {
  const nodes: SceneNode[] = [
    mesh({
      id: 'n_circuitboard1',
      name: '实验底板',
      position: [0, -0.01, 0],
      geometry: box(1, 0.02, 0.6),
      materialId: MATERIAL_IDS.board,
      receiveShadow: true,
    }),
    mesh({
      id: 'n_circuitbat001',
      name: '电池',
      position: [-0.3, 0.07, -0.15],
      geometry: cylinder(0.07, 0.22, 28),
      materialId: MATERIAL_IDS.battery,
      rotation: rotationZ(90),
    }),
    mesh({
      id: 'n_circuitbatcap',
      name: '电池正极',
      position: [-0.175, 0.07, -0.15],
      geometry: cylinder(0.025, 0.03, 20),
      materialId: MATERIAL_IDS.switch,
      rotation: rotationZ(90),
    }),
    mesh({
      id: 'n_circuitbulb001',
      name: '灯泡底座',
      position: [0.3, 0.03, -0.15],
      geometry: cylinder(0.05, 0.06, 24),
      materialId: MATERIAL_IDS.switch,
    }),
    mesh({
      id: 'n_circuitbulbglass',
      name: '灯泡玻璃',
      position: [0.3, 0.13, -0.15],
      geometry: sphere(0.09, 28, 18),
      materialId: MATERIAL_IDS.bulb,
      castShadow: false,
    }),
    mesh({
      id: 'n_circuitswitch1',
      name: '开关底座',
      position: [0, 0.015, 0.15],
      geometry: box(0.14, 0.03, 0.08),
      materialId: MATERIAL_IDS.switch,
    }),
    mesh({
      id: 'n_circuitlever1',
      name: '开关闸刀',
      position: [0.02, 0.045, 0.15],
      geometry: box(0.11, 0.014, 0.024),
      materialId: MATERIAL_IDS.wire,
      rotation: rotationZ(-12),
    }),
  ]

  const wires: Array<[string, [number, number, number], [number, number, number]]> = [
    ['n_circuitwire01', [-0.3, 0.012, -0.15], [0.3, 0.012, -0.15]],
    ['n_circuitwire02', [0.3, 0.012, -0.15], [0.3, 0.012, 0.15]],
    ['n_circuitwire03', [0.3, 0.012, 0.15], [0.07, 0.012, 0.15]],
    ['n_circuitwire04', [-0.07, 0.012, 0.15], [-0.3, 0.012, 0.15]],
    ['n_circuitwire05', [-0.3, 0.012, 0.15], [-0.3, 0.012, -0.15]],
  ]
  for (const [id, from, to] of wires) {
    nodes.push(segment(id, '导线', from, to, 0.011, MATERIAL_IDS.wire))
  }

  nodes.push(directionalLight('n_circuitlight', '主光', [1.8, 2.6, 2.2], [0, 0.1, 0], 2.2))
  return nodes
}

// —— 4. 地球自转 ——

const EARTH_TILT = 23.5

function earthNodes(): SceneNode[] {
  const tilt = group('n_earthtilt01', '地轴倾角', [0, 0.62, 0], null, rotationZ(EARTH_TILT))
  const globe = group('n_earthglobe1', '地球（自转）', [0, 0, 0], tilt.id)

  const landPatches: Array<[[number, number, number], [number, number, number]]> = [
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

  const nodes: SceneNode[] = [
    tilt,
    globe,
    mesh({
      id: 'n_earthsphere1',
      name: '地球球体',
      parentId: globe.id,
      position: [0, 0, 0],
      geometry: sphere(0.5, 48, 32),
      materialId: MATERIAL_IDS.earth,
    }),
  ]

  landPatches.forEach(([position, scale], index) => {
    nodes.push(
      mesh({
        id: `n_earthland${String(index + 1).padStart(2, '0')}`,
        name: `陆地 ${index + 1}`,
        parentId: globe.id,
        position,
        geometry: sphere(1, 24, 14),
        materialId: MATERIAL_IDS.land,
        scale,
        castShadow: false,
      }),
    )
  })

  nodes.push(
    mesh({
      id: 'n_earthaxis001',
      name: '地轴',
      parentId: tilt.id,
      position: [0, 0, 0],
      geometry: cylinder(0.007, 1.36, 12),
      materialId: MATERIAL_IDS.axis,
      castShadow: false,
    }),
    mesh({
      id: 'n_earthaxistip',
      name: '北极标记',
      parentId: tilt.id,
      position: [0, 0.72, 0],
      geometry: cone(0.032, 0.08),
      materialId: MATERIAL_IDS.equator,
    }),
    mesh({
      id: 'n_earthequator',
      name: '赤道',
      parentId: tilt.id,
      position: [0, 0, 0],
      geometry: torus(0.505, 0.006, 10, 96),
      materialId: MATERIAL_IDS.equator,
      rotation: rotationX(90),
      castShadow: false,
    }),
    mesh({
      id: 'n_earthground1',
      name: '参考地面',
      position: [0, 0, 0],
      geometry: plane(3, 3),
      materialId: MATERIAL_IDS.ground,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    directionalLight('n_earthlight01', '太阳光', [3, 3.6, 2.6], [0, 0.62, 0], 2.6),
  )

  return nodes
}

// —— 5. DNA 双螺旋 ——

const DNA_LEVELS = 16
const DNA_RADIUS = 0.17
const DNA_RISE = 0.047
const DNA_TWIST = 30

function dnaNodes(): SceneNode[] {
  const root = group('n_dnagroup001', 'DNA 双螺旋', [0, 0.62, 0])
  const nodes: SceneNode[] = [root]

  for (let level = 0; level < DNA_LEVELS; level += 1) {
    const angle = (level * DNA_TWIST * Math.PI) / 180
    const y = (level - (DNA_LEVELS - 1) / 2) * DNA_RISE
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const strandA: [number, number, number] = [cos * DNA_RADIUS, y, sin * DNA_RADIUS]
    const strandB: [number, number, number] = [-cos * DNA_RADIUS, y, -sin * DNA_RADIUS]
    const suffix = String(level + 1).padStart(2, '0')

    nodes.push(
      mesh({
        id: `n_dnabackA${suffix}`,
        name: `骨架 A ${level + 1}`,
        parentId: root.id,
        position: strandA,
        geometry: sphere(0.03, 16, 10),
        materialId: MATERIAL_IDS.dnaBackbone,
      }),
      mesh({
        id: `n_dnabackB${suffix}`,
        name: `骨架 B ${level + 1}`,
        parentId: root.id,
        position: strandB,
        geometry: sphere(0.03, 16, 10),
        materialId: MATERIAL_IDS.dnaBackbone,
      }),
    )

    const pairMaterials =
      level % 2 === 0
        ? [MATERIAL_IDS.dnaAT, MATERIAL_IDS.dnaTA]
        : [MATERIAL_IDS.dnaGC, MATERIAL_IDS.dnaCG]
    const rotation = rotationY((-level * DNA_TWIST * 180) / 180)

    nodes.push(
      mesh({
        id: `n_dnabaseA${suffix}`,
        name: `碱基对 ${level + 1} A 侧`,
        parentId: root.id,
        position: [(cos * DNA_RADIUS) / 2, y, (sin * DNA_RADIUS) / 2],
        geometry: box(DNA_RADIUS, 0.012, 0.012),
        materialId: pairMaterials[0]!,
        rotation,
      }),
      mesh({
        id: `n_dnabaseB${suffix}`,
        name: `碱基对 ${level + 1} B 侧`,
        parentId: root.id,
        position: [(-cos * DNA_RADIUS) / 2, y, (-sin * DNA_RADIUS) / 2],
        geometry: box(DNA_RADIUS, 0.012, 0.012),
        materialId: pairMaterials[1]!,
        rotation,
      }),
    )
  }

  nodes.push(
    mesh({
      id: 'n_dnaground001',
      name: '参考地面',
      position: [0, 0, 0],
      geometry: plane(2.4, 2.4),
      materialId: MATERIAL_IDS.ground,
      rotation: rotationX(-90),
      castShadow: false,
    }),
    directionalLight('n_dnalight0001', '主光', [2.2, 3.2, 2.6], [0, 0.62, 0], 2.4),
  )
  return nodes
}

// —— 相机 ——

const CAMERAS: Record<EducationTemplateKind, DefaultCameraInput> = {
  atom: { position: [1.6, 1.5, 2], target: [0, 0.62, 0], fov: 38 },
  apollonius: { position: [0.6, 1.5, 1.9], target: [0.1, 0.1, 0], fov: 40 },
  circuit: { position: [0.9, 1.4, 1.5], target: [0, 0.08, 0], fov: 40 },
  earth: { position: [1.5, 1.35, 1.9], target: [0, 0.62, 0], fov: 38 },
  dna: { position: [1.2, 1.5, 1.7], target: [0, 0.62, 0], fov: 38 },
}

const NODE_BUILDERS: Record<EducationTemplateKind, () => SceneNode[]> = {
  atom: atomNodes,
  apollonius: apolloniusNodes,
  circuit: circuitNodes,
  earth: earthNodes,
  dna: dnaNodes,
}

/** 模板动画：地球自转 / DNA 整体旋转 / 原子电子层公转 / 灯泡呼吸。 */
function educationAnimation(kind: EducationTemplateKind): SceneAnimation | undefined {
  if (kind === 'earth') {
    return animation(12, [spinTrack('n_earthglobe1', 12, 1)])
  }
  if (kind === 'dna') {
    return animation(12, [spinTrack('n_dnagroup001', 12, 1)])
  }
  if (kind === 'atom') {
    return animation(8, [
      spinTrack('n_atompivot01', 8, 2),
      spinTrack('n_atompivot02', 8, 1),
      scaleTrack('n_atomnucleus', 4, [1, 1, 1], [1.04, 1.04, 1.04]),
    ])
  }
  if (kind === 'circuit') {
    return animation(2, [scaleTrack('n_circuitbulbglass', 2, [1, 1, 1], [1.06, 1.06, 1.06])])
  }
  return undefined
}

/**
 * 生成教育教学模板场景（v2 底稿形状 + v3 顶层 animation）。
 * 保存前由调用方 `composeSceneV3` 校验；失败即为模板数据问题。
 */
export function createEducationTemplateScene(
  kind: EducationTemplateKind,
  options: CreateEducationTemplateOptions = {},
): Scene {
  const camera = options.camera ?? CAMERAS[kind]
  const base = createDefaultScene({
    projectType: 'education',
    camera,
    now: options.now,
  })

  const scene: Scene = {
    ...base,
    materials: educationMaterials(),
    nodes: [...base.nodes, ...NODE_BUILDERS[kind]()],
    editor: { ...base.editor, activeCameraId: CAMERA_ID },
  }

  const animationValue = educationAnimation(kind)
  if (animationValue) scene.animation = animationValue

  return scene
}

export const EDUCATION_TEMPLATE_KINDS: EducationTemplateKind[] = [
  'atom',
  'apollonius',
  'circuit',
  'earth',
  'dna',
]
