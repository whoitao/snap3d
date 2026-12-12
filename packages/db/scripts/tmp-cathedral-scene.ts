/**
 * 一次性脚本：为「圣弥厄尔大教堂」项目生成青岛天主教堂场景。
 * 直接写生产库前会校验 parseSceneV3 与 revision 守卫，并在写后回读确认。
 *
 * 比例参考实景照片：双塔 + 中殿 + 横厅十字平面 + 半圆后殿；
 * 立面下部为浅灰粗石基座，上部为米黄抹灰石，红瓦尖顶。
 * 节点预算按 interior 类型配置上限校验（当前上限 1000）。
 */
import { and, eq } from 'drizzle-orm'

import { parseSceneV3 } from '@snap3d/scene'

import { closeDatabase, getDatabase } from '../src/client'
import { loadEnv, readDatabaseUrl } from '../src/env'
import { projects, projectTypes } from '../src/schema'

const PROJECT_ID = 'fc4a0491-0795-4112-9dbd-319a2a3c4680'
const NOW = new Date().toISOString()

type Vec3 = [number, number, number]
type Quat = [number, number, number, number]
type NodeIn = Record<string, unknown>

const IDENTITY: Quat = [0, 0, 0, 1]
const rad = (deg: number) => (deg * Math.PI) / 180

function qy(deg: number): Quat {
  const h = rad(deg) / 2
  return [0, Math.sin(h), 0, Math.cos(h)]
}
function qx(deg: number): Quat {
  const h = rad(deg) / 2
  return [Math.sin(h), 0, 0, Math.cos(h)]
}
function qz(deg: number): Quat {
  const h = rad(deg) / 2
  return [0, 0, Math.sin(h), Math.cos(h)]
}
function qmul(a: Quat, b: Quat): Quat {
  const [ax, ay, az, aw] = a
  const [bx, by, bz, bw] = b
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ]
}

function norm(v: Vec3): Vec3 {
  const l = Math.hypot(...v) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}
function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/** 与 three.js 相机一致：+Z 为相机后方，看向 -Z。 */
function quatLookAt(position: Vec3, target: Vec3): Quat {
  const z = norm(sub(position, target))
  const up: Vec3 = Math.abs(z[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0]
  const x = norm(cross(up, z))
  const y = cross(z, x)
  const m00 = x[0]
  const m01 = y[0]
  const m02 = z[0]
  const m10 = x[1]
  const m11 = y[1]
  const m12 = z[1]
  const m20 = x[2]
  const m21 = y[2]
  const m22 = z[2]
  const trace = m00 + m11 + m22
  let q: Quat
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s]
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s]
  }
  return normQuat(q)
}
function normQuat(q: Quat): Quat {
  const l = Math.hypot(...q) || 1
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]
}

const nodes: NodeIn[] = []
let seq = 0
const nid = () => `n_cat${String(++seq).padStart(5, '0')}`

function groupAt(
  name: string,
  parentId: string | null,
  position: Vec3 = [0, 0, 0],
  rotation: Quat = IDENTITY,
): string {
  const id = nid()
  nodes.push({
    id,
    type: 'group',
    name,
    parentId,
    transform: { position, rotation, scale: [1, 1, 1] },
    visible: true,
    locked: false,
  })
  return id
}

function group(name: string, parentId: string | null): string {
  return groupAt(name, parentId)
}

interface MeshOptions {
  name: string
  parent: string
  geometry: Record<string, unknown>
  material: string
  position: Vec3
  rotation?: Quat
  scale?: Vec3
  castShadow?: boolean
  receiveShadow?: boolean
}

function mesh(o: MeshOptions): string {
  const id = nid()
  nodes.push({
    id,
    type: 'mesh',
    name: o.name,
    parentId: o.parent,
    transform: {
      position: o.position,
      rotation: o.rotation ?? IDENTITY,
      scale: o.scale ?? [1, 1, 1],
    },
    visible: true,
    locked: false,
    geometry: o.geometry,
    materialId: o.material,
    castShadow: o.castShadow ?? true,
    receiveShadow: o.receiveShadow ?? true,
  })
  return id
}

const boxGeo = (width: number, height: number, depth: number) => ({
  kind: 'primitive',
  shape: 'box',
  params: { width, height, depth },
})
const cylinderGeo = (radiusTop: number, radiusBottom: number, height: number, seg = 16) => ({
  kind: 'primitive',
  shape: 'cylinder',
  params: { radiusTop, radiusBottom, height, radialSegments: seg },
})
const coneGeo = (radius: number, height: number, seg = 16) => ({
  kind: 'primitive',
  shape: 'cone',
  params: { radius, height, radialSegments: seg },
})
const sphereGeo = (radius: number, ws = 16, hs = 10) => ({
  kind: 'primitive',
  shape: 'sphere',
  params: { radius, widthSegments: ws, heightSegments: hs },
})
const torusGeo = (radius: number, tube: number, radial = 8, tubular = 32) => ({
  kind: 'primitive',
  shape: 'torus',
  params: { radius, tube, radialSegments: radial, tubularSegments: tubular },
})
const wedgeGeo = (width: number, height: number, depth: number) => ({
  kind: 'primitive',
  shape: 'wedge',
  params: { width, height, depth, uvRotation: 0 },
})
const sweepGeo = (points: [number, number, number][], radius: number) => ({
  kind: 'sweep',
  shape: 'sweep',
  points,
  radius,
  radialSegments: 6,
  tubularSegments: Math.min(256, Math.max(8, points.length * 4)),
  curve: 'polyline',
  closed: false,
})

function addBox(
  name: string,
  parent: string,
  material: string,
  size: Vec3,
  position: Vec3,
  rotation: Quat = IDENTITY,
) {
  return mesh({ name, parent, material, position, rotation, geometry: boxGeo(...size) })
}

/** 平面局部坐标 (lx, ly, lz) → 绕 Y 旋转后的世界坐标。 */
function place(
  origin: Vec3,
  yawDeg: number,
  local: Vec3,
  localRot: Quat = IDENTITY,
): { position: Vec3; rotation: Quat } {
  const c = Math.cos(rad(yawDeg))
  const s = Math.sin(rad(yawDeg))
  return {
    position: [
      origin[0] + local[0] * c + local[2] * s,
      origin[1] + local[1],
      origin[2] - local[0] * s + local[2] * c,
    ],
    rotation: qmul(qy(yawDeg), localRot),
  }
}

interface ArchWindowOptions {
  name: string
  parent: string
  origin: Vec3
  yaw: number
  width: number
  height: number
  glass: string
  frame: string
  sill?: boolean
  louver?: boolean
}

/**
 * 圆拱窗：深色玻璃 / 红色百叶衬板 + 半圆顶 + 石质券脸。
 * 普通窗 3–4 个节点；百叶窗用一条蛇形 sweep 表现叶片。
 */
function addArchWindow(o: ArchWindowOptions) {
  const r = o.width / 2
  const glass = place(o.origin, o.yaw, [0, o.height / 2, 0.03])
  mesh({
    name: `${o.name}玻璃`,
    parent: o.parent,
    material: o.glass,
    geometry: boxGeo(o.width, o.height, 0.1),
    ...glass,
  })
  const disc = place(o.origin, o.yaw, [0, o.height, 0.03], qx(90))
  mesh({
    name: `${o.name}拱顶`,
    parent: o.parent,
    material: o.glass,
    geometry: cylinderGeo(r, r, 0.1, 20),
    ...disc,
  })
  const pts: [number, number, number][] = []
  for (let i = 0; i <= 8; i += 1) {
    const a = Math.PI - (Math.PI * i) / 8
    pts.push([Math.cos(a) * (r + 0.04), Math.sin(a) * (r + 0.04), 0])
  }
  const arch = place(o.origin, o.yaw, [0, o.height, 0.06])
  mesh({
    name: `${o.name}券脸`,
    parent: o.parent,
    material: o.frame,
    geometry: sweepGeo(pts, 0.085),
    ...arch,
  })
  if (o.louver) {
    const slats: [number, number, number][] = []
    const top = o.height - 0.25
    const count = Math.min(10, Math.max(3, Math.round(o.height / 0.9)))
    const step = (top - 0.38) / count
    const slatH = Math.min(0.2, step * 0.4)
    let y = 0.38
    let flip = false
    for (let i = 0; i < count; i += 1) {
      const left = -r + 0.12
      const right = r - 0.12
      slats.push([flip ? right : left, y, 0])
      slats.push([flip ? left : right, y, 0])
      slats.push([flip ? left : right, y + slatH, 0])
      flip = !flip
      y += step
    }
    if (slats.length >= 2) {
      const louver = place(o.origin, o.yaw, [0, 0, 0.1])
      mesh({
        name: `${o.name}叶片`,
        parent: o.parent,
        material: 'mat_catlouver2',
        geometry: sweepGeo(slats, 0.04),
        ...louver,
      })
    }
  }
  if (o.sill) {
    const sill = place(o.origin, o.yaw, [0, -0.1, 0.07])
    mesh({
      name: `${o.name}窗台`,
      parent: o.parent,
      material: o.frame,
      geometry: boxGeo(o.width + 0.3, 0.16, 0.26),
      ...sill,
    })
  }
}

/** 暗色简窗：2 个节点，用于背面/内侧等不常看的立面。 */
function addDarkPanel(
  name: string,
  parent: string,
  origin: Vec3,
  yaw: number,
  width: number,
  height: number,
) {
  const r = width / 2
  const body = place(origin, yaw, [0, height / 2, 0.03])
  mesh({ name, parent, material: 'mat_catglass2', geometry: boxGeo(width, height, 0.08), ...body })
  const top = place(origin, yaw, [0, height, 0.03], qx(90))
  mesh({
    name: `${name}顶`,
    parent,
    material: 'mat_catglass2',
    geometry: cylinderGeo(r, r, 0.08, 16),
    ...top,
  })
}

/** 窗棂：浅色玻璃窗上的白色竖/横棂各一根（2 个节点）。 */
function addMuntins(
  name: string,
  parent: string,
  origin: Vec3,
  yaw: number,
  width: number,
  height: number,
) {
  const vertical = place(origin, yaw, [0, height / 2, 0.1])
  mesh({
    name: `${name}竖棂`,
    parent,
    material: 'mat_catcream2',
    geometry: boxGeo(0.055, height, 0.055),
    ...vertical,
  })
  const horizontal = place(origin, yaw, [0, height * 0.56, 0.1])
  mesh({
    name: `${name}横棂`,
    parent,
    material: 'mat_catcream2',
    geometry: boxGeo(width, 0.055, 0.055),
    ...horizontal,
  })
}

/** 齿饰带：一排连续盲拱，一条 sweep 完成（相邻拱共用柱脚点）。 */
function addCorbelFrieze(
  name: string,
  parent: string,
  origin: Vec3,
  yaw: number,
  baseY: number,
  width: number,
  height: number,
  arches: number,
) {
  const step = width / arches
  const pts: [number, number, number][] = [[-width / 2, 0, 0]]
  for (let i = 0; i < arches; i += 1) {
    const x = -width / 2 + i * step
    pts.push([x + step * 0.18, height * 0.55, 0])
    pts.push([x + step * 0.5, height, 0])
    pts.push([x + step * 0.82, height * 0.55, 0])
    pts.push([x + step, 0, 0])
  }
  const p = place(origin, yaw, [0, baseY, 0.1])
  mesh({
    name,
    parent,
    material: 'mat_catcream2',
    geometry: sweepGeo(pts, 0.045),
    ...p,
  })
}

interface RoseOptions {
  name: string
  parent: string
  origin: Vec3
  yaw: number
  radius: number
  petals: number
  petalGlass?: boolean
}

/** 玫瑰窗：整组（玻璃圆盘 + 外圈 + 内圈 + 花瓣石环 + 可选花瓣彩玻）挂在一个分组下。 */
function addRose(o: RoseOptions) {
  // 分组承担 origin/yaw，子节点只写局部坐标，便于在编辑器里整体选中、移动。
  const rose = groupAt(o.name, o.parent, o.origin, qy(o.yaw))

  mesh({
    name: `${o.name}玻璃`,
    parent: rose,
    material: 'mat_catglass2',
    geometry: cylinderGeo(o.radius, o.radius, 0.1, 48),
    position: [0, 0, 0.02],
    rotation: qx(90),
  })
  mesh({
    name: `${o.name}外圈`,
    parent: rose,
    material: 'mat_catcream2',
    geometry: torusGeo(o.radius + 0.08, 0.2, 10, 48),
    position: [0, 0, 0.14],
  })
  mesh({
    name: `${o.name}内圈`,
    parent: rose,
    material: 'mat_catcream2',
    geometry: torusGeo(o.radius * 0.27, 0.1, 8, 32),
    position: [0, 0, 0.14],
  })
  const ringR = o.radius * 0.62
  const petalR = o.radius * 0.19
  for (let i = 0; i < o.petals; i += 1) {
    const a = (i * Math.PI * 2) / o.petals
    const local: Vec3 = [Math.cos(a) * ringR, Math.sin(a) * ringR, 0.15]
    mesh({
      name: `${o.name}花瓣`,
      parent: rose,
      material: 'mat_catcream2',
      geometry: torusGeo(petalR, 0.075, 6, 20),
      position: local,
    })
    if (o.petalGlass) {
      mesh({
        name: `${o.name}彩玻`,
        parent: rose,
        material: 'mat_catroseglass',
        geometry: cylinderGeo(petalR * 0.86, petalR * 0.86, 0.06, 16),
        position: [local[0], local[1], 0.1],
        rotation: qx(90),
      })
    }
  }
}

/** 对称人字屋顶：ridge 沿局部 Z（yaw=90 时沿世界 X）。 */
function gableRoof(
  parent: string,
  name: string,
  center: Vec3,
  yaw: number,
  width: number,
  length: number,
  baseY: number,
  height: number,
  material = 'mat_catroof3',
) {
  const right = place(center, yaw, [width / 4, baseY + height / 2, 0])
  mesh({
    name: `${name}右坡`,
    parent,
    material,
    geometry: wedgeGeo(width / 2, height, length),
    ...right,
  })
  const left = place(center, yaw, [-width / 4, baseY + height / 2, 0], qy(180))
  mesh({
    name: `${name}左坡`,
    parent,
    material,
    geometry: wedgeGeo(width / 2, height, length),
    ...left,
  })
  mesh({
    name: `${name}正脊`,
    parent,
    material: 'mat_catroof4',
    geometry: boxGeo(0.32, 0.32, length),
    position: [center[0], baseY + height, center[2]],
    rotation: qy(yaw),
  })
}

// —— 材质 ——
const materials: Record<string, Record<string, unknown>> = {}
function material(id: string, name: string, params: Record<string, unknown>) {
  materials[id] = {
    name,
    sourceMaterialId: null,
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
    side: 'front',
    alphaTest: 0,
    ...params,
  }
}

material('mat_catgrey01', '浅灰粗石', {
  baseColor: '#b9b3a6',
  roughness: 0.94,
  metalness: 0.01,
})
material('mat_cattan01', '米黄石灰墙', {
  baseColor: '#dcc69b',
  roughness: 0.88,
  metalness: 0.01,
})
material('mat_catcream2', '浅米色线脚', {
  baseColor: '#ecdfc4',
  roughness: 0.82,
  metalness: 0.01,
})
material('mat_catroof3', '赤陶红瓦', {
  baseColor: '#b4553c',
  roughness: 0.76,
  metalness: 0.02,
})
material('mat_catroof4', '深红瓦脊', {
  baseColor: '#7d3829',
  roughness: 0.8,
  metalness: 0.02,
})
material('mat_catroof5', '瓦垄缝', {
  baseColor: '#8f3f2e',
  roughness: 0.86,
  metalness: 0.02,
})
material('mat_catglass2', '深色玻璃', {
  baseColor: '#26313d',
  roughness: 0.18,
  metalness: 0.4,
})
material('mat_catglass3', '浅色窗玻璃', {
  baseColor: '#b7c8d3',
  roughness: 0.22,
  metalness: 0.32,
})
material('mat_catroseglass', '玫瑰窗彩玻', {
  baseColor: '#54679b',
  roughness: 0.12,
  metalness: 0.45,
  emissive: '#1a2a4d',
  emissiveIntensity: 0.35,
})
material('mat_catlouver2', '红褐百叶', {
  baseColor: '#5a3429',
  roughness: 0.74,
  metalness: 0.01,
})
material('mat_catiron2', '锻铁', {
  baseColor: '#1d1f22',
  roughness: 0.4,
  metalness: 0.8,
})
material('mat_catwood2', '红木大门', {
  baseColor: '#7a3d2b',
  roughness: 0.66,
  metalness: 0.02,
})
material('mat_catplaza2', '广场石铺装', {
  baseColor: '#9a958b',
  roughness: 0.95,
  metalness: 0,
})
material('mat_catleaf2', '松柏绿', {
  baseColor: '#46613f',
  roughness: 0.86,
  metalness: 0,
})
material('mat_cattrunk2', '树干', {
  baseColor: '#6e543b',
  roughness: 0.9,
  metalness: 0,
})
material('mat_catglow2', '暖光灯罩', {
  baseColor: '#f6e2b8',
  emissive: '#ffcf8a',
  emissiveIntensity: 2.2,
  roughness: 0.5,
  metalness: 0,
})
material('mat_catmedal1', '红色圆形饰章', {
  baseColor: '#a63d2f',
  roughness: 0.78,
  metalness: 0.02,
})

// —— 场景结构 ——
const root = group('圣弥厄尔大教堂', null)
const gSite = group('场地与广场', root)
const gFacade = group('正立面', root)
const gTowerL = group('左塔', root)
const gTowerR = group('右塔', root)
const gNave = group('中殿与侧廊', root)
const gTransept = group('横厅', root)
const gChoir = group('唱诗席与后殿', root)
const gAnnex = group('附属体量', root)
const gLight = group('灯光', root)

const FLOOR = 0.9
const TOWER_CX = 10.5
const TOWER_CZ = -3.9
const TOWER_HALF = 4.45
const TOWER_FRONT_Z = 0.6

// —— 相机 ——
const cameraPosition: Vec3 = [44, 19, 82]
const cameraTarget: Vec3 = [0, 25, -6]
nodes.push({
  id: 'cam_cathero01',
  type: 'camera',
  name: '主相机',
  camera: {
    kind: 'perspective',
    fov: 37,
    near: 0.1,
    far: 800,
    target: cameraTarget,
  },
  parentId: null,
  locked: false,
  visible: true,
  transform: {
    position: cameraPosition,
    rotation: quatLookAt(cameraPosition, cameraTarget),
    scale: [1, 1, 1],
  },
})

// —— 场地 ——
addBox('前广场', gSite, 'mat_catplaza2', [72, 0.12, 28], [0, 0.06, 15])
addBox('教堂石基座', gSite, 'mat_catplaza2', [44, 0.9, 68], [0, 0.45, -31.5])
addBox('石基座压顶', gSite, 'mat_catcream2', [44.2, 0.06, 68.2], [0, 0.93, -31.5])
// 门前三级台阶
addBox('台阶一', gSite, 'mat_catcream2', [14, 0.9, 1.2], [0, 0.45, 2.6])
addBox('台阶二', gSite, 'mat_catcream2', [16, 0.6, 1.2], [0, 0.3, 3.8])
addBox('台阶三', gSite, 'mat_catcream2', [18, 0.3, 1.2], [0, 0.15, 5.0])

// 铁艺围栏（中央留门洞）
for (const side of [-1, 1] as const) {
  const x0 = side * 2.6
  const x1 = side * 18
  const cx = (x0 + x1) / 2
  const len = Math.abs(x1 - x0)
  addBox('围栏下横杆', gSite, 'mat_catiron2', [len, 0.06, 0.06], [cx, 0.55, 22])
  addBox('围栏上横杆', gSite, 'mat_catiron2', [len, 0.06, 0.06], [cx, 1.42, 22])
  for (let i = 0; i < 8; i += 1) {
    const x = x0 + side * ((i + 0.5) * (len / 8))
    addBox('围栏立杆', gSite, 'mat_catiron2', [0.055, 1.35, 0.055], [x, 0.75, 22])
  }
}
for (const x of [-18, 18, -2.6, 2.6]) {
  addBox('围栏石柱', gSite, 'mat_catcream2', [0.55, 1.75, 0.55], [x, 0.875, 22])
}

// 松柏与行道树
for (const side of [-1, 1] as const) {
  mesh({
    name: '柏树干',
    parent: gSite,
    material: 'mat_cattrunk2',
    geometry: cylinderGeo(0.16, 0.22, 1.4, 10),
    position: [side * 19, 0.7, 15],
  })
  for (const [y, r, h] of [
    [2.4, 1.55, 2.8],
    [4.2, 1.2, 2.4],
    [5.6, 0.8, 1.8],
  ] as [number, number, number][]) {
    mesh({
      name: '柏树冠',
      parent: gSite,
      material: 'mat_catleaf2',
      geometry: coneGeo(r, h, 12),
      position: [side * 19, y, 15],
    })
  }
  mesh({
    name: '行道树干',
    parent: gSite,
    material: 'mat_cattrunk2',
    geometry: cylinderGeo(0.18, 0.26, 2.6, 10),
    position: [side * 26, 1.3, 24],
  })
  mesh({
    name: '行道树冠一',
    parent: gSite,
    material: 'mat_catleaf2',
    geometry: sphereGeo(2.1, 14, 9),
    position: [side * 26, 4.2, 24],
  })
  mesh({
    name: '行道树冠二',
    parent: gSite,
    material: 'mat_catleaf2',
    geometry: sphereGeo(1.5, 12, 8),
    position: [side * 26 + 0.9, 5.1, 24.4],
  })
}

// 门前路灯
for (const side of [-1, 1] as const) {
  mesh({
    name: '路灯杆',
    parent: gSite,
    material: 'mat_catiron2',
    geometry: cylinderGeo(0.07, 0.1, 3.8, 10),
    position: [side * 13, 1.9, 12],
  })
  addBox('路灯罩', gSite, 'mat_catglow2', [0.32, 0.46, 0.32], [side * 13, 4.05, 12])
  mesh({
    name: '路灯帽',
    parent: gSite,
    material: 'mat_catiron2',
    geometry: coneGeo(0.3, 0.26, 4),
    position: [side * 13, 4.42, 12],
  })
}

// —— 正立面 ——
// 中央主体：米黄墙 + 浅灰基座 + 两侧壁柱 + 横向线脚
addBox('正立面墙体', gFacade, 'mat_cattan01', [12, 31.8, 1.6], [0, FLOOR + 15.9, -0.8])
addBox('正立面灰石基座', gFacade, 'mat_catgrey01', [12.05, 12.1, 0.3], [0, 6.95, -0.2])
addBox('立面左壁柱', gFacade, 'mat_catcream2', [0.68, 31.8, 0.6], [-5.75, FLOOR + 15.9, 0.16])
addBox('立面右壁柱', gFacade, 'mat_catcream2', [0.68, 31.8, 0.6], [5.75, FLOOR + 15.9, 0.16])
for (const y of [13.0, 22.9, 32.6]) {
  addBox('立面横向线脚', gFacade, 'mat_catcream2', [12.4, 0.34, 0.64], [0, y, 0.12])
}
addBox('立面顶部女儿墙', gFacade, 'mat_catcream2', [12.7, 0.42, 1.1], [0, 32.91, -0.1])
addBox('立面顶部压顶', gFacade, 'mat_catcream2', [13.0, 0.14, 1.25], [0, 33.19, -0.1])

// 玫瑰窗（照片中直径约 7.4 m，恰在中央三联窗下方）
addRose({
  name: '玫瑰窗',
  parent: gFacade,
  origin: [0, 19.4, 0.02],
  yaw: 0,
  radius: 3.7,
  petals: 8,
  petalGlass: true,
})
addBox('玫瑰窗下框', gFacade, 'mat_catcream2', [6.9, 0.28, 0.36], [0, 15.5, 0.05])

// 主入口：深色门洞 + 三层嵌套券 + 柱列 + 半圆鼓室 + 山花
addBox('大门暗龛', gFacade, 'mat_catglass2', [5.5, 6.4, 0.2], [0, FLOOR + 3.2, 0.02])
// 门柱与柱头（左右各三根）
for (const x of [-4.25, -3.65, -3.05, 3.05, 3.65, 4.25]) {
  mesh({
    name: '大门柱身',
    parent: gFacade,
    material: 'mat_catcream2',
    geometry: cylinderGeo(0.15, 0.17, 6.3, 10),
    position: [x, FLOOR + 3.15, 0.34],
  })
  addBox('大门柱头', gFacade, 'mat_catcream2', [0.42, 0.22, 0.42], [x, FLOOR + 6.4, 0.34])
}
// 三层半圆券
for (const [r, tube] of [
  [2.8, 0.18],
  [3.35, 0.16],
  [3.9, 0.14],
] as [number, number][]) {
  const pts: [number, number, number][] = []
  for (let i = 0; i <= 10; i += 1) {
    const a = Math.PI - (Math.PI * i) / 10
    pts.push([Math.cos(a) * r, Math.sin(a) * r, 0])
  }
  mesh({
    name: '大门嵌套券',
    parent: gFacade,
    material: 'mat_catcream2',
    geometry: sweepGeo(pts, tube),
    position: [0, FLOOR + 6.3, 0.4],
  })
}
// 木门扇、门梃、铁艺压条
addBox('左门扇', gFacade, 'mat_catwood2', [2.55, 4.3, 0.14], [-1.3, FLOOR + 2.15, 0.3])
addBox('右门扇', gFacade, 'mat_catwood2', [2.55, 4.3, 0.14], [1.3, FLOOR + 2.15, 0.3])
addBox('门中梃', gFacade, 'mat_catcream2', [0.16, 4.4, 0.2], [0, FLOOR + 2.2, 0.34])
for (const x of [-1.3, 1.3]) {
  addBox('门扇铁艺横带', gFacade, 'mat_catiron2', [2.1, 0.1, 0.05], [x, FLOOR + 2.1, 0.39])
  addBox('门扇铁艺横带', gFacade, 'mat_catiron2', [2.1, 0.1, 0.05], [x, FLOOR + 3.5, 0.39])
}
// 鼓室：矩形衬板 + 半圆盘 + 放射线 + 铁十字
addBox('鼓室衬板', gFacade, 'mat_catcream2', [5.3, 2.0, 0.22], [0, FLOOR + 5.3, 0.12])
mesh({
  name: '鼓室半圆',
  parent: gFacade,
  material: 'mat_catcream2',
  geometry: cylinderGeo(2.65, 2.65, 0.22, 40),
  position: [0, FLOOR + 6.3, 0.1],
  rotation: qx(90),
})
for (let i = 0; i < 7; i += 1) {
  const a = rad(30 + i * 20)
  const rr = 1.25
  mesh({
    name: '鼓室放射线',
    parent: gFacade,
    material: 'mat_catcream2',
    geometry: boxGeo(2.1, 0.07, 0.08),
    position: [Math.cos(a) * rr, FLOOR + 6.3 + Math.sin(a) * rr, 0.24],
    rotation: qz(30 + i * 20),
  })
}
addBox('鼓室铁十字竖', gFacade, 'mat_catiron2', [0.13, 1.55, 0.08], [0, FLOOR + 5.9, 0.3])
addBox('鼓室铁十字横', gFacade, 'mat_catiron2', [0.85, 0.13, 0.08], [0, FLOOR + 6.25, 0.3])
// 门上山花 + 圆窗
addBox('门山花底', gFacade, 'mat_catcream2', [7.4, 0.38, 0.5], [0, 11.3, 0.2])
mesh({
  name: '门山花左',
  parent: gFacade,
  material: 'mat_catcream2',
  geometry: wedgeGeo(3.7, 2.6, 0.5),
  position: [-1.85, 12.6, 0.2],
  rotation: qy(180),
})
mesh({
  name: '门山花右',
  parent: gFacade,
  material: 'mat_catcream2',
  geometry: wedgeGeo(3.7, 2.6, 0.5),
  position: [1.85, 12.6, 0.2],
})
mesh({
  name: '门山花圆窗玻璃',
  parent: gFacade,
  material: 'mat_catglass2',
  geometry: cylinderGeo(0.52, 0.52, 0.1, 20),
  position: [0, 12.45, 0.48],
  rotation: qx(90),
})
mesh({
  name: '门山花圆窗框',
  parent: gFacade,
  material: 'mat_catcream2',
  geometry: torusGeo(0.6, 0.09, 6, 24),
  position: [0, 12.45, 0.5],
})
// 门两侧红色窄窗
for (const x of [-5.05, 5.05]) {
  addBox('侧窄窗红框', gFacade, 'mat_catmedal1', [0.82, 2.7, 0.12], [x, 3.0, 0.2])
  addBox('侧窄窗玻璃', gFacade, 'mat_catglass2', [0.6, 2.4, 0.1], [x, 3.0, 0.3])
}

// 玫瑰窗上方三联窗：浅色玻璃 + 白棂 + 石质窗间柱（照片中窗高约 3.4 m）
for (const x of [-1.3, 0, 1.3]) {
  addArchWindow({
    name: '三联窗',
    parent: gFacade,
    origin: [x, 23.8, 0.08],
    yaw: 0,
    width: 1.05,
    height: 3.45,
    glass: 'mat_catglass3',
    frame: 'mat_catcream2',
  })
  addMuntins('三联窗', gFacade, [x, 23.8, 0.1], 0, 0.95, 3.3)
}
for (const x of [-0.65, 0.65]) {
  mesh({
    name: '三联窗间柱',
    parent: gFacade,
    material: 'mat_catcream2',
    geometry: cylinderGeo(0.09, 0.09, 3.6, 8),
    position: [x, 25.6, 0.14],
  })
}
// 三联窗石框（照片中三扇窗嵌在浅米色方框里）
for (const x of [-2.05, 2.05]) {
  addBox('三联窗石框', gFacade, 'mat_catcream2', [0.3, 4.5, 0.22], [x, 25.65, 0.12])
}
addBox('三联窗石框顶', gFacade, 'mat_catcream2', [4.4, 0.3, 0.24], [0, 27.95, 0.12])
addBox('三联窗台', gFacade, 'mat_catcream2', [4.4, 0.2, 0.32], [0, 23.7, 0.12])

// 女儿墙下七连盲拱饰带（照片中 30.2–32.0 m）
addCorbelFrieze('立面连拱饰带', gFacade, [0, 0, 0.02], 0, 30.35, 5.7, 1.05, 7)

// —— 双塔 ——
for (const side of [-1, 1] as const) {
  const g = side < 0 ? gTowerL : gTowerR
  const cx = side * TOWER_CX
  const outerYaw = side > 0 ? 90 : -90
  const outerX = cx + side * TOWER_HALF
  const frontOrigin: Vec3 = [cx, 0, TOWER_FRONT_Z]
  const outerOrigin: Vec3 = [outerX, 0, TOWER_CZ]
  const backOrigin: Vec3 = [cx, 0, TOWER_CZ - TOWER_HALF]

  // 基座 + 塔身 + 线脚 + 隅石
  addBox('塔基座', g, 'mat_catgrey01', [9.6, 0.8, 9.6], [cx, 1.3, TOWER_CZ])
  addBox('塔灰石下段', g, 'mat_catgrey01', [9, 12.1, 9], [cx, 6.95, TOWER_CZ])
  addBox('塔米黄塔身', g, 'mat_cattan01', [8.9, 28, 8.9], [cx, 27.0, TOWER_CZ])
  for (const y of [4.4, 7.9, 11.4]) {
    addBox('塔基粗石横带', g, 'mat_catcream2', [9.12, 0.16, 9.12], [cx, y, TOWER_CZ])
  }
  for (const y of [13.05, 24.05]) {
    addBox('塔身线脚', g, 'mat_catcream2', [9.5, 0.34, 9.5], [cx, y, TOWER_CZ])
  }
  addBox('塔顶檐口', g, 'mat_catcream2', [9.7, 0.6, 9.7], [cx, 41.3, TOWER_CZ])
  for (const dx of [-1, 1] as const) {
    for (const dz of [-1, 1] as const) {
      addBox(
        '塔角隅石',
        g,
        'mat_catcream2',
        [0.36, 28, 0.36],
        [cx + dx * 4.3, 27.0, TOWER_CZ + dz * 4.3],
      )
    }
  }

  // 正面完整窗、外侧面简化窗；背面 / 内侧暗色简窗
  // 照片分层：下层单窗 → 中层单窗 → 齿饰带 → 下层双联百叶 → 齿饰带 → 上层双联百叶
  for (const face of [
    { origin: frontOrigin, yaw: 0, outer: false, detail: true },
    { origin: outerOrigin, yaw: outerYaw, outer: true, detail: true },
  ]) {
    // 东塔东墙下段被突出的楼梯塔遮住，真实立面上没有这两扇大窗
    if (!(side > 0 && face.outer)) {
      // 下段单窗：浅色玻璃 + 白棂（照片中透光，不是百叶）
      addArchWindow({
        name: '塔下段窗',
        parent: g,
        origin: [face.origin[0], 14.7, face.origin[2]],
        yaw: face.yaw,
        width: 1.4,
        height: 4.8,
        glass: 'mat_catglass3',
        frame: 'mat_catcream2',
        sill: true,
      })
      if (face.detail) {
        addMuntins('塔下段窗', g, [face.origin[0], 14.7, face.origin[2]], face.yaw, 1.3, 4.6)
      }
    }
    // 中层单窗（照片中在成对钟窗下方）
    addArchWindow({
      name: '塔中层窗',
      parent: g,
      origin: [face.origin[0], 24.8, face.origin[2]],
      yaw: face.yaw,
      width: 1.4,
      height: 3.4,
      glass: 'mat_catglass3',
      frame: 'mat_catcream2',
      sill: true,
    })
    if (face.detail) {
      addMuntins('塔中层窗', g, [face.origin[0], 24.8, face.origin[2]], face.yaw, 1.3, 3.2)
    }
    // 两道齿饰带
    addCorbelFrieze('塔身下齿饰带', g, face.origin, face.yaw, 29.15, 5.4, 1.05, 7)
    addCorbelFrieze('塔身上齿饰带', g, face.origin, face.yaw, 35.3, 5.4, 1.05, 7)
    // 两层成对高窗：正面深色百叶 + 石间柱，外侧面用简化暗窗
    for (const [name, baseY] of [
      ['塔钟楼下层窗', 30.55],
      ['塔钟楼上层窗', 36.65],
    ] as [string, number][]) {
      for (const dx of [-0.8, 0.8]) {
        const off = place(face.origin, face.yaw, [dx, 0, 0])
        addArchWindow({
          name,
          parent: g,
          origin: [off.position[0], baseY, off.position[2]],
          yaw: face.yaw,
          width: 1.05,
          height: 3.8,
          glass: 'mat_catlouver2',
          frame: 'mat_catcream2',
          sill: true,
          louver: face.detail,
        })
      }
      if (face.detail) {
        const mullion = place(face.origin, face.yaw, [0, 0, 0.05])
        addBox(
          '塔钟楼窗间柱',
          g,
          'mat_catcream2',
          [0.24, 4.25, 0.22],
          [mullion.position[0], baseY + 2.125, mullion.position[2]],
          qy(face.yaw),
        )
      }
    }
  }
  // 塔正门（仅正面）
  addBox('塔门木扇', g, 'mat_catwood2', [1.8, 3.4, 0.14], [cx, FLOOR + 1.7, TOWER_FRONT_Z + 0.06])
  mesh({
    name: '塔门拱顶',
    parent: g,
    material: 'mat_catwood2',
    geometry: cylinderGeo(0.9, 0.9, 0.14, 18),
    position: [cx, FLOOR + 3.4, TOWER_FRONT_Z + 0.06],
    rotation: qx(90),
  })
  const doorArch: [number, number, number][] = []
  for (let i = 0; i <= 8; i += 1) {
    const a = Math.PI - (Math.PI * i) / 8
    doorArch.push([Math.cos(a) * 0.97, Math.sin(a) * 0.97, 0])
  }
  mesh({
    name: '塔门券脸',
    parent: g,
    material: 'mat_catcream2',
    geometry: sweepGeo(doorArch, 0.08),
    position: [cx, FLOOR + 3.4, TOWER_FRONT_Z + 0.12],
  })

  // 背面 / 内侧简窗：背面留上下两段；内侧贴住中央主体，完全不可见，不再布窗
  addDarkPanel('塔背下段窗', g, [backOrigin[0], 14.7, backOrigin[2]], 180, 1.4, 4.8)
  addDarkPanel('塔背钟楼窗', g, [backOrigin[0], 30.4, backOrigin[2]], 180, 2.6, 10.4)

  // 三面山花 + 红色饰章
  const gableFaces = [
    { origin: [cx, 0, TOWER_FRONT_Z + 0.02] as Vec3, yaw: 0 },
    { origin: [outerX + side * 0.02, 0, TOWER_CZ] as Vec3, yaw: outerYaw },
    { origin: [cx, 0, TOWER_CZ - TOWER_HALF - 0.02] as Vec3, yaw: 180 },
  ]
  for (const face of gableFaces) {
    const half = 4.45
    const ph = 3.4
    const baseY = 41.6
    const left = place(face.origin, face.yaw, [-half / 2, baseY + ph / 2, 0.15], qy(180))
    mesh({
      name: '塔山花左',
      parent: g,
      material: 'mat_catcream2',
      geometry: wedgeGeo(half, ph, 0.4),
      ...left,
    })
    const right = place(face.origin, face.yaw, [half / 2, baseY + ph / 2, 0.15])
    mesh({
      name: '塔山花右',
      parent: g,
      material: 'mat_catcream2',
      geometry: wedgeGeo(half, ph, 0.4),
      ...right,
    })
    const medal = place(face.origin, face.yaw, [0, 43.5, 0.42], qx(90))
    mesh({
      name: '塔山花红饰章',
      parent: g,
      material: 'mat_catmedal1',
      geometry: cylinderGeo(0.56, 0.56, 0.12, 24),
      ...medal,
    })
    const medalRing = place(face.origin, face.yaw, [0, 43.5, 0.45])
    mesh({
      name: '塔山花饰章石圈',
      parent: g,
      material: 'mat_catcream2',
      geometry: torusGeo(0.62, 0.07, 6, 24),
      ...medalRing,
    })
  }

  // 四坡红瓦尖顶 + 灯座 + 石球 + 铁十字
  mesh({
    name: '塔尖顶',
    parent: g,
    material: 'mat_catroof3',
    geometry: coneGeo(6.65, 10.3, 4),
    position: [cx, 46.75, TOWER_CZ],
    rotation: qy(45),
  })
  // 瓦垄：两个高度各一道，四面绕一圈，模拟红瓦横向铺瓦线
  for (const t of [0.16, 0.4, 0.64]) {
    const y = 41.6 + 10.3 * t
    const hw = 4.7 * (1 - t)
    addBox('塔顶瓦垄前', g, 'mat_catroof5', [hw * 2, 0.05, 0.07], [cx, y, TOWER_CZ + hw])
    addBox('塔顶瓦垄后', g, 'mat_catroof5', [hw * 2, 0.05, 0.07], [cx, y, TOWER_CZ - hw])
    addBox('塔顶瓦垄右', g, 'mat_catroof5', [0.07, 0.05, hw * 2], [cx + hw, y, TOWER_CZ])
    addBox('塔顶瓦垄左', g, 'mat_catroof5', [0.07, 0.05, hw * 2], [cx - hw, y, TOWER_CZ])
  }
  mesh({
    name: '塔顶灯座',
    parent: g,
    material: 'mat_catcream2',
    geometry: cylinderGeo(0.45, 0.58, 0.95, 10),
    position: [cx, 52.4, TOWER_CZ],
  })
  mesh({
    name: '塔顶石球',
    parent: g,
    material: 'mat_catcream2',
    geometry: sphereGeo(0.3, 12, 8),
    position: [cx, 53.05, TOWER_CZ],
  })
  addBox('塔顶十字竖', g, 'mat_catiron2', [0.14, 2.4, 0.14], [cx, 54.45, TOWER_CZ])
  addBox('塔顶十字横', g, 'mat_catiron2', [1.1, 0.14, 0.14], [cx, 54.8, TOWER_CZ])
}

// —— 中殿与侧廊 ——
addBox('中殿墙体', gNave, 'mat_cattan01', [12, 16.6, 26], [0, 9.2, -19])
gableRoof(gNave, '中殿屋顶', [0, 0, -19], 0, 12.4, 26.2, 17.5, 7.0)
// 高侧窗
/** 东侧高窗：三扇高窗 + 一条连续券线（照片中东立面的成排高窗）。 */
function addEastClerestory() {
  const origin: Vec3 = [6.03, 0, -17]
  const yaw = 90
  const baseY = 12.5
  const height = 3.7
  const width = 1.3
  const r = width / 2
  for (const lx of [-7, 0, 7]) {
    const glass = place(origin, yaw, [lx, baseY + height / 2, 0.03])
    mesh({
      name: '中殿东高窗玻璃',
      parent: gNave,
      material: 'mat_catglass2',
      geometry: boxGeo(width, height, 0.1),
      ...glass,
    })
    const top = place(origin, yaw, [lx, baseY + height, 0.03], qx(90))
    mesh({
      name: '中殿东高窗拱顶',
      parent: gNave,
      material: 'mat_catglass2',
      geometry: cylinderGeo(r, r, 0.1, 20),
      ...top,
    })
  }
  const pts: [number, number, number][] = []
  for (const lx of [-7, 0, 7]) {
    for (let i = 0; i <= 8; i += 1) {
      const a = Math.PI - (Math.PI * i) / 8
      pts.push([lx + Math.cos(a) * (r + 0.05), Math.sin(a) * (r + 0.05), 0])
    }
  }
  const frame = place(origin, yaw, [0, baseY + height, 0.07])
  mesh({
    name: '中殿东高窗券线',
    parent: gNave,
    material: 'mat_catcream2',
    geometry: sweepGeo(pts, 0.08),
    ...frame,
  })
}
addEastClerestory()
for (const z of [-10, -17, -24]) {
  addArchWindow({
    name: '中殿高窗',
    parent: gNave,
    origin: [-6.03, 13.4, z],
    yaw: -90,
    width: 1.25,
    height: 2.7,
    glass: 'mat_catglass2',
    frame: 'mat_catcream2',
  })
}
// 侧廊
for (const side of [-1, 1] as const) {
  addBox('侧廊墙体', gNave, 'mat_cattan01', [4, 7.6, 26], [side * 8, 4.7, -19])
  const roof = place([side * 8, 0, -19], side > 0 ? 0 : 180, [0, 10.5, 0])
  mesh({
    name: '侧廊单坡屋面',
    parent: gNave,
    material: 'mat_catroof3',
    geometry: wedgeGeo(4.4, 4.0, 26.4),
    ...roof,
  })
  for (const z of [-10, -18, -26]) {
    addBox('侧廊扶壁', gNave, 'mat_catcream2', [0.8, 9.2, 1.2], [side * 10.5, 5.5, z])
    addBox('侧廊扶壁压顶', gNave, 'mat_catcream2', [0.95, 0.35, 1.35], [side * 10.5, 10.2, z])
  }
  for (const z of [-10, -18]) {
    addArchWindow({
      name: '侧廊窗',
      parent: gNave,
      origin: [side * 10.02, 4.0, z],
      yaw: side > 0 ? 90 : -90,
      width: 1.15,
      height: 3.2,
      glass: 'mat_catglass2',
      frame: 'mat_catcream2',
      sill: true,
    })
  }
}

// —— 横厅（东西向，跨中殿）——
addBox('横厅主体', gTransept, 'mat_cattan01', [40, 16.6, 14], [0, 9.2, -39])
// 横厅是一整片连续屋面：东端山墙后只有一道正脊，不再另加交叉部四坡顶
gableRoof(gTransept, '横厅屋顶', [0, 0, -39], 90, 14.4, 40.4, 17.5, 7.0)
// 横厅两端山墙 + 圆窗 + 三联窗 + 门
for (const side of [-1, 1] as const) {
  const x = side * 20
  const yaw = side > 0 ? 90 : -90
  const origin: Vec3 = [x + side * 0.02, 0, -39]
  // 山墙三角
  const half = 7
  for (const dir of [-1, 1] as const) {
    const p = place(origin, yaw, [(dir * half) / 2, 17.5 + 3.5, 0.1], dir < 0 ? qy(180) : IDENTITY)
    mesh({
      name: '横厅山墙',
      parent: gTransept,
      material: 'mat_catcream2',
      geometry: wedgeGeo(half, 7.0, 0.4),
      ...p,
    })
  }
  if (side > 0) {
    // 东端山墙：大圆窗抬高放大，与照片中的玫瑰窗一致
    addRose({
      name: '东横厅圆窗',
      parent: gTransept,
      origin: [20.36, 18.9, -39],
      yaw,
      radius: 2.35,
      petals: 4,
    })
    // 圆窗下三扇高长窗，共用一条券线
    const baseY = 5.4
    const winH = 8.0
    const winW = 0.9
    const r = winW / 2
    for (const lx of [-1.45, 0, 1.45]) {
      const glass = place(origin, yaw, [lx, baseY + winH / 2, 0.03])
      mesh({
        name: '东横厅高窗玻璃',
        parent: gTransept,
        material: 'mat_catglass2',
        geometry: boxGeo(winW, winH, 0.1),
        ...glass,
      })
      const top = place(origin, yaw, [lx, baseY + winH, 0.03], qx(90))
      mesh({
        name: '东横厅高窗拱顶',
        parent: gTransept,
        material: 'mat_catglass2',
        geometry: cylinderGeo(r, r, 0.1, 20),
        ...top,
      })
    }
    const pts: [number, number, number][] = []
    for (const lx of [-1.45, 0, 1.45]) {
      for (let i = 0; i <= 8; i += 1) {
        const a = Math.PI - (Math.PI * i) / 8
        pts.push([lx + Math.cos(a) * (r + 0.05), Math.sin(a) * (r + 0.05), 0])
      }
    }
    const frame = place(origin, yaw, [0, baseY + winH, 0.07])
    mesh({
      name: '东横厅高窗券线',
      parent: gTransept,
      material: 'mat_catcream2',
      geometry: sweepGeo(pts, 0.08),
      ...frame,
    })
  } else {
    addRose({
      name: '横厅圆窗',
      parent: gTransept,
      origin: [x + side * 0.04, 14.2, -39],
      yaw,
      radius: 1.9,
      petals: 4,
    })
    for (const dx of [-1.45, 0, 1.45]) {
      const p = place(origin, yaw, [dx, 0, 0.05])
      addArchWindow({
        name: '横厅三联窗',
        parent: gTransept,
        origin: [p.position[0], 5.2, p.position[2]],
        yaw,
        width: 0.8,
        height: 3.6,
        glass: 'mat_catglass2',
        frame: 'mat_catcream2',
      })
    }
  }
  const door = place(origin, yaw, [0, 0, 0.08])
  addBox(
    '横厅侧门木扇',
    gTransept,
    'mat_catwood2',
    [2.0, 3.4, 0.14],
    [door.position[0], FLOOR + 1.7, door.position[2]],
    qy(yaw),
  )
  const doorTop = place(origin, yaw, [0, 3.4, 0.08], qx(90))
  mesh({
    name: '横厅侧门拱顶',
    parent: gTransept,
    material: 'mat_catwood2',
    geometry: cylinderGeo(1.0, 1.0, 0.14, 16),
    position: [doorTop.position[0], FLOOR + 3.4, doorTop.position[2]],
    rotation: doorTop.rotation,
  })
  for (const z of [-35, -43]) {
    addBox('横厅扶壁', gTransept, 'mat_catcream2', [0.9, 10.5, 1.2], [side * 20.3, 5.25, z])
  }
  if (side > 0) {
    // 山墙檐带
    addBox('东横厅山墙檐带', gTransept, 'mat_catcream2', [0.5, 0.4, 14.25], [20.15, 17.35, -39])
    // 玫瑰花窗上方的三联小拱
    const panel = place(origin, yaw, [0, 22.2, 0.36])
    mesh({
      name: '东山墙三联小拱衬板',
      parent: gTransept,
      material: 'mat_catlouver2',
      geometry: boxGeo(2.2, 1.15, 0.08),
      ...panel,
    })
    const slitPts: [number, number, number][] = []
    for (const lx of [-0.72, 0, 0.72]) {
      for (let i = 0; i <= 6; i += 1) {
        const a = Math.PI - (Math.PI * i) / 6
        slitPts.push([lx + Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0])
      }
    }
    const slitFrame = place(origin, yaw, [0, 21.9, 0.42])
    mesh({
      name: '东山墙三联小拱券线',
      parent: gTransept,
      material: 'mat_catcream2',
      geometry: sweepGeo(slitPts, 0.045),
      ...slitFrame,
    })
    // 东侧门廊：两片侧墙 + 红瓦小峰顶
    addBox('东门廊侧墙', gTransept, 'mat_catcream2', [2.2, 3.6, 0.36], [21.2, 2.7, -37.32])
    addBox('东门廊侧墙', gTransept, 'mat_catcream2', [2.2, 3.6, 0.36], [21.2, 2.7, -40.68])
    gableRoof(gTransept, '东门廊屋顶', [21.2, 0, -39], 90, 3.6, 2.4, 4.5, 1.15)
  }
}

// 横厅两侧屋面小窗（东面照片中北坡无老虎窗，仅保留南坡）
for (const side of [-1, 1] as const) {
  if (side < 0) continue
  for (const x of [-12, 12]) {
    mesh({
      name: '横厅屋面小窗',
      parent: gTransept,
      material: 'mat_catroof4',
      geometry: wedgeGeo(0.9, 0.8, 1.0),
      position: [x, 20.3, side * 4.1 + -39],
      rotation: side > 0 ? qy(180) : IDENTITY,
    })
  }
}

// —— 唱诗席与后殿 ——
addBox('唱诗席墙体', gChoir, 'mat_cattan01', [12, 16.6, 12], [0, 9.2, -52])
gableRoof(gChoir, '唱诗席屋顶', [0, 0, -52], 0, 12.4, 12.2, 17.5, 7.0)
mesh({
  name: '后殿半圆墙',
  parent: gChoir,
  material: 'mat_cattan01',
  geometry: cylinderGeo(6.8, 6.8, 15.6, 20),
  position: [0, 8.7, -58],
})
mesh({
  name: '后殿檐口圈',
  parent: gChoir,
  material: 'mat_catcream2',
  geometry: cylinderGeo(7.05, 7.05, 0.4, 20),
  position: [0, 16.5, -58],
})
mesh({
  name: '后殿锥顶',
  parent: gChoir,
  material: 'mat_catroof3',
  geometry: coneGeo(7.1, 6.2, 20),
  position: [0, 19.8, -58],
})
mesh({
  name: '后殿顶石球',
  parent: gChoir,
  material: 'mat_catcream2',
  geometry: sphereGeo(0.3, 10, 8),
  position: [0, 23.0, -58],
})
addBox('后殿十字竖', gChoir, 'mat_catiron2', [0.12, 2.0, 0.12], [0, 24.0, -58])
addBox('后殿十字横', gChoir, 'mat_catiron2', [0.9, 0.12, 0.12], [0, 24.3, -58])
for (const a of [-45, 0, 45]) {
  const r = 6.83
  const x = Math.sin(rad(a)) * r
  const z = -58 - Math.cos(rad(a)) * r
  addArchWindow({
    name: '后殿窗',
    parent: gChoir,
    origin: [x, 5.2, z],
    yaw: 180 - a,
    width: 1.15,
    height: 4.4,
    glass: 'mat_catglass2',
    frame: 'mat_catcream2',
    sill: true,
  })
}
// 两侧小半圆龛
for (const side of [-1, 1] as const) {
  mesh({
    name: '后殿小龛墙',
    parent: gChoir,
    material: 'mat_cattan01',
    geometry: cylinderGeo(2.6, 2.6, 7.6, 12),
    position: [side * 8.2, 4.7, -55.5],
  })
  mesh({
    name: '后殿小龛顶',
    parent: gChoir,
    material: 'mat_catroof3',
    geometry: coneGeo(2.75, 2.3, 12),
    position: [side * 8.2, 9.7, -55.5],
  })
  addArchWindow({
    name: '后殿小龛窗',
    parent: gChoir,
    origin: [side * 10.82, 3.6, -55.5],
    yaw: side > 0 ? 90 : -90,
    width: 0.7,
    height: 2.2,
    glass: 'mat_catglass2',
    frame: 'mat_catcream2',
  })
}

// —— 附属体量 ——
// 右前方八角楼梯塔
mesh({
  name: '楼梯塔墙',
  parent: gAnnex,
  material: 'mat_cattan01',
  geometry: cylinderGeo(1.9, 2.05, 20.4, 8),
  position: [17.0, 11.1, 0.6],
  rotation: qy(22.5),
})
mesh({
  name: '楼梯塔檐口',
  parent: gAnnex,
  material: 'mat_catcream2',
  geometry: cylinderGeo(2.15, 2.15, 0.3, 8),
  position: [17.0, 21.4, 0.6],
  rotation: qy(22.5),
})
mesh({
  name: '楼梯塔锥顶',
  parent: gAnnex,
  material: 'mat_catroof3',
  geometry: coneGeo(2.3, 3.4, 8),
  position: [17.0, 23.25, 0.6],
  rotation: qy(22.5),
})
for (const y of [7.5, 13.5, 18.5]) {
  addBox('楼梯塔窄窗', gAnnex, 'mat_catglass2', [0.12, 1.5, 0.4], [19.0, y, 0.6])
}
// 楼梯塔与塔身呼应的浅米色水平线脚
for (const [y, r] of [
  [7.9, 2.06],
  [13.05, 2.02],
  [18.5, 1.98],
] as [number, number][]) {
  mesh({
    name: '楼梯塔线脚',
    parent: gAnnex,
    material: 'mat_catcream2',
    geometry: cylinderGeo(r, r, 0.2, 8),
    position: [17.0, y, 0.6],
    rotation: qy(22.5),
  })
}
// 右后圣器房（贴横厅后侧与唱诗席东墙）
addBox('圣器房墙体', gAnnex, 'mat_cattan01', [8, 6, 6], [10.5, 3.9, -48.5])
mesh({
  name: '圣器房四坡顶',
  parent: gAnnex,
  material: 'mat_catroof3',
  geometry: coneGeo(5.7, 2.8, 4),
  position: [10.5, 8.3, -48.5],
  rotation: qy(45),
})
addBox('圣器房窗', gAnnex, 'mat_catglass2', [0.1, 2.0, 1.4], [14.52, 4.2, -48.5])

// —— 补光 ——
nodes.push({
  id: nid(),
  type: 'light',
  name: '立面暖光',
  parentId: gLight,
  light: {
    kind: 'directional',
    color: '#ffe6c7',
    intensity: 0.7,
    target: [0, 20, 0],
    castShadow: false,
  },
  locked: false,
  visible: true,
  transform: {
    position: [38, 34, 48],
    rotation: IDENTITY,
    scale: [1, 1, 1],
  },
})

const scene = {
  meta: {
    appVersion: '0.1.0',
    createdAt: '2026-12-06T07:52:26.392Z',
    updatedAt: NOW,
  },
  projectType: 'interior',
  units: 'm',
  environment: {
    environmentId: 'outdoor.daylight',
    background: {
      type: 'gradient',
      color: '#5f9fe0',
      from: '#4f86c9',
      to: '#cfe4ff',
    },
    exposure: 1,
    toneMapping: 'ACESFilmic',
    environmentIntensity: 1,
  },
  materials,
  nodes,
  editor: {
    activeCameraId: 'cam_cathero01',
    activeTool: 'translate',
    space: 'world',
    grid: true,
    snap: { translate: 0.01, rotate: 15, scale: 0.1 },
    bookmarks: [
      {
        id: 'front',
        name: '正面视角',
        position: [0, 8, 92],
        target: [0, 26, 0],
        kind: 'perspective',
        fov: 32,
      },
      {
        id: 'front-three-quarter',
        name: '正面 3/4',
        position: [44, 19, 82],
        target: [0, 25, -6],
        kind: 'perspective',
        fov: 37,
      },
      {
        id: 'aerial',
        name: '鸟瞰',
        position: [62, 82, 78],
        target: [0, 6, -30],
        kind: 'perspective',
        fov: 46,
      },
    ],
  },
  schemaVersion: 3,
  rendering: {
    version: 1,
    shadows: { enabled: true, mapSize: 2048, type: 'pcfsoft', radius: 1 },
    ground: { enabled: true, color: '#8b8a82', size: 300 },
    postProcessing: { version: 1, enabled: false, quality: 'medium', effects: [] },
  },
}

async function main() {
  readDatabaseUrl()
  loadEnv()
  const db = getDatabase()

  const [row] = await db
    .select({
      id: projects.id,
      revision: projects.revision,
      schemaVersion: projects.schemaVersion,
      scene: projects.scene,
      typeConfig: projectTypes.config,
    })
    .from(projects)
    .innerJoin(projectTypes, eq(projects.projectTypeId, projectTypes.id))
    .where(eq(projects.id, PROJECT_ID))

  if (!row) throw new Error('项目不存在')

  const limits = (row.typeConfig as { sceneLimits?: Record<string, number> }).sceneLimits ?? {}
  console.log(`生成节点：${nodes.length}`)
  const parsed = parseSceneV3(scene, {
    maxNodes: limits.maxNodes,
    maxShadowLights: limits.maxShadowLights,
  })
  if (!parsed.success) {
    console.error(JSON.stringify(parsed.issues, null, 2))
    throw new Error('场景校验失败')
  }

  const meshCount = parsed.data.nodes.filter((n) => n.type === 'mesh').length
  const groupCount = parsed.data.nodes.filter((n) => n.type === 'group').length
  const lightCount = parsed.data.nodes.filter((n) => n.type === 'light').length
  const bytes = JSON.stringify(parsed.data).length
  console.log(
    `校验通过：${parsed.data.nodes.length} 节点（group ${groupCount} / mesh ${meshCount} / light ${lightCount}），` +
      `材质 ${Object.keys(parsed.data.materials).length}，约 ${(bytes / 1024).toFixed(0)} KB，` +
      `上限 ${limits.maxNodes}`,
  )
  console.log(`当前 revision ${row.revision}，准备写入 revision ${row.revision + 1}`)

  if (process.argv.includes('--dry-run')) {
    await closeDatabase()
    return
  }

  const [updated] = await db
    .update(projects)
    .set({
      scene: parsed.data,
      schemaVersion: 3,
      revision: row.revision + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(projects.id, PROJECT_ID), eq(projects.revision, row.revision)))
    .returning({ revision: projects.revision, updatedAt: projects.updatedAt })

  if (!updated) throw new Error('写入失败：revision 守卫未命中')

  const [check] = await db
    .select({
      revision: projects.revision,
      schemaVersion: projects.schemaVersion,
      scene: projects.scene,
    })
    .from(projects)
    .where(eq(projects.id, PROJECT_ID))
  const checkParsed = parseSceneV3(check.scene, {
    maxNodes: limits.maxNodes,
    maxShadowLights: limits.maxShadowLights,
  })
  if (!checkParsed.success) throw new Error('写后回读校验失败')
  console.log(
    `写入成功：revision ${updated.revision}，回读 ${checkParsed.data.nodes.length} 节点，` +
      `schemaVersion ${check.schemaVersion}`,
  )

  await closeDatabase()
}

void main()
