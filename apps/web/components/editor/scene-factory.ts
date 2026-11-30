import {
  DEFAULT_MATERIAL_PARAMS,
  DEFAULT_PRIMITIVE_PARAMS,
  type PrimitiveGeometry,
  type PrimitiveShape,
  type PublicAssetPreset,
  type PublicMaterial,
} from '@snap3d/shared'
import {
  createIdentityTransform,
  createSceneId,
  getGroundOffset,
  type LightNodeConfig,
  type Scene,
  type SceneMaterial,
  type SceneNode,
} from '@snap3d/scene'

export type LightKind = LightNodeConfig['kind']

export type DragPayload =
  | { kind: 'primitive'; shape: PrimitiveShape }
  | { kind: 'asset'; assetId: string }
  | { kind: 'light'; lightKind: LightKind }

export const DRAG_MIME = 'application/x-snap3d'

const LENGTH_PARAMS = new Set([
  'width',
  'height',
  'depth',
  'radius',
  'radiusTop',
  'radiusBottom',
  'tube',
  'length',
])

export interface DragPayloadSource {
  dataTransfer: DataTransfer | null
}

export function setDragPayload(event: DragPayloadSource, payload: DragPayload): void {
  if (!event.dataTransfer) return
  event.dataTransfer.setData(DRAG_MIME, JSON.stringify(payload))
  event.dataTransfer.effectAllowed = 'copy'
}

export function readDragPayload(event: DragPayloadSource): DragPayload | null {
  try {
    const raw = event.dataTransfer?.getData(DRAG_MIME)
    if (!raw) return null
    const parsed = JSON.parse(raw) as DragPayload
    if (parsed.kind === 'primitive' || parsed.kind === 'asset' || parsed.kind === 'light') {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

/** 后台素材以项目类型单位保存，入场景前统一换算为米。 */
export function scaleGeometry(geometry: PrimitiveGeometry, scale: number): PrimitiveGeometry {
  if (scale === 1) return geometry

  const params: Record<string, number> = {}
  for (const [key, value] of Object.entries(geometry.params)) {
    params[key] = LENGTH_PARAMS.has(key) ? value * scale : value
  }

  return { ...geometry, params } as PrimitiveGeometry
}

export function createPrimitiveGeometry(shape: PrimitiveShape): PrimitiveGeometry {
  return {
    kind: 'primitive',
    shape,
    params: { ...DEFAULT_PRIMITIVE_PARAMS[shape] },
  } as PrimitiveGeometry
}

export interface CreatePrimitiveNodeOptions {
  shape: PrimitiveShape
  name: string
  position: [number, number, number]
  materialId: string | null
  unitScale?: number
  rotation?: [number, number, number, number]
}

export function createPrimitiveNode(options: CreatePrimitiveNodeOptions): SceneNode {
  const geometry = scaleGeometry(createPrimitiveGeometry(options.shape), options.unitScale ?? 1)
  const position = [...options.position] as [number, number, number]

  if (options.shape === 'plane') {
    position[1] = 0
  } else {
    position[1] += geometry.params
      ? getGroundOffset({
          id: createSceneId('n'),
          type: 'mesh',
          name: options.name,
          parentId: null,
          transform: createIdentityTransform(position),
          geometry,
          materialId: options.materialId,
          visible: true,
          locked: false,
          castShadow: true,
          receiveShadow: true,
        })
      : 0
  }

  return {
    id: createSceneId('n'),
    type: 'mesh',
    name: options.name,
    parentId: null,
    transform: {
      position,
      rotation: options.rotation ?? [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    geometry,
    materialId: options.materialId,
    visible: true,
    locked: false,
    castShadow: true,
    receiveShadow: true,
  }
}

const LIGHT_DEFAULTS: Record<LightKind, Omit<LightNodeConfig, 'kind'>> = {
  ambient: {
    color: '#ffffff',
    intensity: 0.6,
    target: [0, 0, 0],
    castShadow: false,
  },
  hemisphere: {
    color: '#ffffff',
    intensity: 0.8,
    target: [0, 0, 0],
    castShadow: false,
  },
  directional: {
    color: '#ffffff',
    intensity: 2.4,
    target: [0, 0, 0],
    castShadow: true,
  },
  point: {
    color: '#ffd7a8',
    intensity: 4,
    target: [0, 0, 0],
    castShadow: true,
    distance: 20,
  },
  spot: {
    color: '#ffffff',
    intensity: 5,
    target: [0, 0, 0],
    castShadow: true,
    distance: 20,
    angle: Math.PI / 7,
    penumbra: 0.35,
  },
}

export function createLightNode(
  kind: LightKind,
  name: string,
  position: [number, number, number],
): SceneNode {
  return {
    id: createSceneId('n'),
    type: 'light',
    name,
    parentId: null,
    transform: { position, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    light: { kind, ...LIGHT_DEFAULTS[kind] },
    visible: true,
    locked: false,
  }
}

export interface AssetInstantiation {
  nodes: SceneNode[]
  rootId: string
  materials: Record<string, SceneMaterial>
}

function resolveSceneMaterial(
  scene: Scene,
  source: PublicMaterial | undefined,
  generated: Record<string, SceneMaterial>,
): string | null {
  if (!source) return null

  for (const [id, material] of Object.entries({ ...scene.materials, ...generated })) {
    if (material.sourceMaterialId === source.id) return id
  }

  const id = createSceneId('mat')
  generated[id] = {
    name: source.name,
    sourceMaterialId: source.id,
    ...source.params,
  }
  return id
}

export interface InstantiateAssetOptions {
  asset: PublicAssetPreset
  material: PublicMaterial | undefined
  scene: Scene
  drop: [number, number, number]
  unitScale: number
  /** 组合素材根节点落点默认贴地，可按需求关掉。 */
  ground?: boolean
}

/** 把后台素材转换为 Scene v1 节点；组合素材展开为 group + 子节点。 */
export function instantiateAsset(options: InstantiateAssetOptions): AssetInstantiation {
  const { asset, material, scene, drop, unitScale } = options
  const generated: Record<string, SceneMaterial> = {}
  const materialId = resolveSceneMaterial(scene, material, generated)

  if (asset.geometry.kind === 'primitive') {
    const root = createPrimitiveNode({
      shape: asset.geometry.shape,
      name: asset.name,
      position: drop,
      materialId,
      unitScale,
      rotation: asset.geometry.shape === 'plane' ? [-0.7071068, 0, 0, 0.7071068] : undefined,
    })

    if (!options.ground) root.transform.position[1] = drop[1]

    return { nodes: [root], rootId: root.id, materials: generated }
  }

  const rootId = createSceneId('n')
  const idMap = new Map<string, string>()

  for (const node of asset.geometry.nodes) {
    idMap.set(node.id, createSceneId('n'))
  }

  const root: SceneNode = {
    id: rootId,
    type: 'group',
    name: asset.name,
    parentId: null,
    transform: createIdentityTransform(drop),
    visible: true,
    locked: false,
  }

  const children: SceneNode[] = asset.geometry.nodes.map((node) => {
    const parentId = node.parentId ? (idMap.get(node.parentId) ?? rootId) : rootId
    const transform = node.transform ?? createIdentityTransform()
    const position: [number, number, number] = [
      transform.position[0] * unitScale,
      transform.position[1] * unitScale,
      transform.position[2] * unitScale,
    ]

    if (node.type === 'group') {
      return {
        id: idMap.get(node.id)!,
        type: 'group',
        name: node.name,
        parentId,
        transform: { ...transform, position },
        visible: node.visible ?? true,
        locked: false,
      }
    }

    return {
      id: idMap.get(node.id)!,
      type: 'mesh',
      name: node.name,
      parentId,
      transform: { ...transform, position },
      geometry: scaleGeometry(node.geometry!, unitScale),
      materialId,
      visible: node.visible ?? true,
      locked: false,
      castShadow: node.castShadow ?? true,
      receiveShadow: node.receiveShadow ?? true,
    }
  })

  return { nodes: [root, ...children], rootId, materials: generated }
}

/** 默认材质不存在时补齐，保证新场景总能渲染。 */
export function ensureDefaultMaterial(scene: Scene): {
  scene: Scene
  materialId: string
} {
  const existing = Object.entries(scene.materials).find(
    ([, material]) => material.sourceMaterialId === null,
  )
  if (existing) return { scene, materialId: existing[0] }

  const id = createSceneId('mat')
  return {
    scene: {
      ...scene,
      materials: {
        ...scene.materials,
        [id]: { name: '默认灰', sourceMaterialId: null, ...DEFAULT_MATERIAL_PARAMS },
      },
    },
    materialId: id,
  }
}
