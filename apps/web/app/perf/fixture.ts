import { estimateTriangles } from '@snap3d/shared'
import {
  createDefaultScene,
  createIdentityTransform,
  type LightSceneNode,
  type MeshSceneNode,
  type Scene,
} from '@snap3d/scene'

/**
 * V2.1.0 性能基线 fixture（D13.1 的第一块）
 *
 * 不依赖 API/数据库，纯前端生成固定场景：
 * - 总节点数 = 请求值（含 1 相机 + 3 灯光），受 Scene maxNodes=500 约束；
 * - 网格用球体并按尺寸选择分段，使 200 节点约 10 万三角面、500 节点约 30 万；
 * - 所有节点共享一个默认材质、同一套变换与阴影设置，保证重复运行可比。
 */
export type PerfGeometryMode = 'shared' | 'unique'

export interface PerfFixture {
  scene: Scene
  requestedNodes: number
  nodeCount: number
  meshCount: number
  triangles: number
  geometryMode: PerfGeometryMode
  grid: { columns: number; rows: number; spacing: number }
  sphereSegments: { widthSegments: number; heightSegments: number }
  camera: {
    position: [number, number, number]
    target: [number, number, number]
    fov: number
    near: number
    far: number
  }
}

const SPACING = 2.2

function sphereSegmentsFor(nodes: number): { widthSegments: number; heightSegments: number } {
  if (nodes > 350) return { widthSegments: 20, heightSegments: 16 }
  return { widthSegments: 16, heightSegments: 16 }
}

function createLight(
  id: string,
  kind: 'ambient' | 'hemisphere' | 'directional',
  position: [number, number, number],
  intensity: number,
  castShadow: boolean,
): LightSceneNode {
  return {
    id,
    type: 'light',
    name: `性能${kind}`,
    parentId: null,
    transform: createIdentityTransform(position),
    visible: true,
    locked: false,
    light: {
      kind,
      color: '#ffffff',
      intensity,
      target: [0, 0, 0],
      castShadow,
    },
  }
}

export function buildPerfFixture(
  requestedNodes: number,
  options: { geometryMode?: PerfGeometryMode } = {},
): PerfFixture {
  const totalNodes = Math.min(500, Math.max(10, Math.round(requestedNodes)))
  const meshCount = totalNodes - 4
  const geometryMode = options.geometryMode ?? 'shared'
  const scene = createDefaultScene({ projectType: 'generic' })

  const segments = sphereSegmentsFor(totalNodes)
  const sharedGeometry = {
    kind: 'primitive' as const,
    shape: 'sphere' as const,
    params: {
      radius: 0.5,
      widthSegments: segments.widthSegments,
      heightSegments: segments.heightSegments,
    },
  }
  const materialId = Object.keys(scene.materials)[0]
  if (!materialId) throw new Error('默认场景缺少材质')

  const columns = Math.ceil(Math.sqrt(meshCount * 1.6))
  const rows = Math.ceil(meshCount / columns)

  const meshes: MeshSceneNode[] = []
  for (let index = 0; index < meshCount; index += 1) {
    const column = index % columns
    const row = Math.floor(index / columns)
    // unique 模式给每个网格一个极小半径差异，geometryCacheKey 因此互不相同；
    // 三角面数量不变，只用来隔离「静态合批」路径（实例化要求重复几何）。
    const geometry =
      geometryMode === 'shared'
        ? sharedGeometry
        : {
            ...sharedGeometry,
            params: { ...sharedGeometry.params, radius: 0.5 + index * 0.0001 },
          }
    meshes.push({
      id: `n_perfmesh${index.toString().padStart(5, '0')}`,
      type: 'mesh',
      name: `性能网格 ${index}`,
      parentId: null,
      transform: createIdentityTransform([
        (column - (columns - 1) / 2) * SPACING,
        0,
        (row - (rows - 1) / 2) * SPACING,
      ]),
      visible: true,
      locked: false,
      geometry,
      materialId,
      castShadow: true,
      receiveShadow: true,
    })
  }

  const lights: LightSceneNode[] = [
    createLight('n_perfhemi0000', 'hemisphere', [0, 8, 0], 0.6, false),
    createLight('n_perfsun00000', 'directional', [8, 14, 10], 2.2, true),
    createLight('n_perfamb00000', 'ambient', [0, 0, 0], 0.2, false),
  ]

  scene.nodes.push(...lights, ...meshes)

  const extent = Math.max(columns, rows) * SPACING
  const cameraPosition: [number, number, number] = [
    extent * 0.55,
    extent * 0.55 + 4,
    extent * 0.9 + 6,
  ]
  const cameraTarget: [number, number, number] = [0, 0, 0]
  const far = Math.max(200, Math.round(extent * 4))

  const cameraNode = scene.nodes.find(
    (node) => node.type === 'camera' && node.id === scene.editor.activeCameraId,
  )
  if (cameraNode && cameraNode.type === 'camera') {
    cameraNode.transform.position = cameraPosition
    cameraNode.camera.target = cameraTarget
    cameraNode.camera.fov = 45
    cameraNode.camera.far = far
  }

  const perMesh = estimateTriangles('sphere', sharedGeometry.params).triangles
  const triangles = perMesh * meshCount

  return {
    scene,
    requestedNodes,
    nodeCount: scene.nodes.length,
    meshCount,
    triangles,
    geometryMode,
    grid: { columns, rows, spacing: SPACING },
    sphereSegments: segments,
    camera: {
      position: cameraPosition,
      target: cameraTarget,
      fov: 45,
      near: 0.1,
      far,
    },
  }
}
