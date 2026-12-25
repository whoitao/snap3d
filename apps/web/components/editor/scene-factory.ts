import {
  DEFAULT_FASTENER_HEAD_TYPE,
  DEFAULT_FASTENER_PART_TYPE,
  DEFAULT_FASTENER_THREAD_GRADE,
  DEFAULT_MATERIAL_PARAMS,
  DEFAULT_PROCEDURAL_PARAMS,
  DEFAULT_REVOLUTION_PROFILE,
  createDefaultGeometryParams,
  createDefaultSweepGeometry,
  scaleEditableGeometry,
  type CompositeNodeMaterial,
  type EditableGeometry,
  type PrimitiveGeometry,
  type PrimitiveShape,
  type ProceduralGeometry,
  type ProceduralShape,
  type PublicAssetPreset,
  type PublicLight,
  type PublicMaterial,
  type SweepGeometry,
} from '@snap3d/shared'
import {
  createIdentityTransform,
  createSceneId,
  getGroundOffset,
  type ImportedModelTemplate,
  type LightNodeConfig,
  type Scene,
  type SceneMaterial,
  type SceneNode,
} from '@snap3d/scene'
import type * as THREE from 'three'

export type LightKind = LightNodeConfig['kind']

export type DragPayload =
  | { kind: 'primitive'; shape: PrimitiveShape }
  | { kind: 'procedural'; shape: ProceduralShape }
  | { kind: 'sweep' }
  | { kind: 'asset'; assetId: string }
  | { kind: 'light'; lightId: string }

export const DRAG_MIME = 'application/x-snap3d'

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
    if (
      parsed.kind === 'primitive' ||
      parsed.kind === 'procedural' ||
      parsed.kind === 'sweep' ||
      parsed.kind === 'asset' ||
      parsed.kind === 'light'
    ) {
      return parsed
    }
    return null
  } catch {
    return null
  }
}

/** 后台素材以项目类型单位保存，入场景前统一换算为米。 */
export function scaleGeometry(geometry: EditableGeometry, scale: number): EditableGeometry {
  if (scale === 1) return geometry
  return scaleEditableGeometry(geometry, scale)
}

export function createPrimitiveGeometry(shape: PrimitiveShape): PrimitiveGeometry {
  return {
    kind: 'primitive',
    shape,
    params: createDefaultGeometryParams(shape),
    // 三角墙 / 梯形墙 / 圆柱墙带洞口字段，新建/重置时给空数组，避免调用方读到 undefined
    ...(shape === 'wedge' || shape === 'trapezoidWall' || shape === 'cylinderWall'
      ? { openings: [] }
      : {}),
  } as PrimitiveGeometry
}

/** Inspector “恢复默认”：保留 primitive/procedural 类型与 shape，重置参数。 */
export function resetGeometryToDefaults(geometry: EditableGeometry): EditableGeometry {
  if (geometry.kind === 'sweep') return geometry
  if (geometry.kind === 'procedural') return createProceduralGeometry(geometry.shape)
  return createPrimitiveGeometry(geometry.shape)
}

export function createProceduralGeometry(shape: ProceduralShape): ProceduralGeometry {
  if (shape === 'surfaceOfRevolution') {
    return {
      kind: 'procedural',
      shape,
      profile: DEFAULT_REVOLUTION_PROFILE,
      params: { ...DEFAULT_PROCEDURAL_PARAMS.surfaceOfRevolution },
    }
  }
  if (shape === 'threadedFastener') {
    return {
      kind: 'procedural',
      shape,
      partType: DEFAULT_FASTENER_PART_TYPE,
      headType: DEFAULT_FASTENER_HEAD_TYPE,
      threadGrade: DEFAULT_FASTENER_THREAD_GRADE,
      params: { ...DEFAULT_PROCEDURAL_PARAMS.threadedFastener },
    }
  }
  if (shape === 'extrusionProfile') {
    return {
      kind: 'procedural',
      shape,
      series: '2020',
      params: { ...DEFAULT_PROCEDURAL_PARAMS.extrusionProfile },
    }
  }
  if (shape === 'wall') {
    return {
      kind: 'procedural',
      shape,
      params: { ...DEFAULT_PROCEDURAL_PARAMS.wall },
      openings: [],
    }
  }
  return {
    kind: 'procedural',
    shape,
    params: { ...DEFAULT_PROCEDURAL_PARAMS[shape] },
  } as unknown as ProceduralGeometry
}

export interface CreatePrimitiveNodeOptions {
  shape: PrimitiveShape
  name: string
  position: [number, number, number]
  materialId: string | null
  unitScale?: number
  rotation?: [number, number, number, number]
  /** 素材自带几何参数；缺省时使用形状默认值。 */
  geometry?: PrimitiveGeometry
}

export function createPrimitiveNode(options: CreatePrimitiveNodeOptions): SceneNode {
  const geometry = scaleGeometry(
    options.geometry ?? createPrimitiveGeometry(options.shape),
    options.unitScale ?? 1,
  )
  const position = [...options.position] as [number, number, number]

  if (options.shape === 'plane') {
    position[1] = 0
  } else {
    position[1] +=
      'params' in geometry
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

export interface CreateProceduralNodeOptions {
  shape: ProceduralShape
  name: string
  position: [number, number, number]
  materialId: string | null
  unitScale?: number
  rotation?: [number, number, number, number]
  geometry?: ProceduralGeometry
}

/** 曲面默认与 primitive 一致：落地、默认材质、可撤销/复制。 */
export function createProceduralNode(options: CreateProceduralNodeOptions): SceneNode {
  const geometry = scaleGeometry(
    options.geometry ?? createProceduralGeometry(options.shape),
    options.unitScale ?? 1,
  ) as ProceduralGeometry
  const position = [...options.position] as [number, number, number]

  const node: SceneNode = {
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
  node.transform.position[1] += getGroundOffset(node)
  return node
}

export interface CreateSweepNodeOptions {
  name: string
  position: [number, number, number]
  materialId: string | null
  geometry?: SweepGeometry
  /** 默认落地；绘制工具给的是世界坐标，不能再按最低点抬升。 */
  ground?: boolean
}

/** 曲线管：支点存局部米制坐标；落地规则与 primitive/procedural 一致。 */
export function createSweepNode(options: CreateSweepNodeOptions): SceneNode {
  const node: SceneNode = {
    id: createSceneId('n'),
    type: 'mesh',
    name: options.name,
    parentId: null,
    transform: {
      position: [...options.position],
      rotation: [0, 0, 0, 1],
      scale: [1, 1, 1],
    },
    geometry: options.geometry ?? createDefaultSweepGeometry(),
    materialId: options.materialId,
    visible: true,
    locked: false,
    castShadow: true,
    receiveShadow: true,
  }
  if (options.ground !== false) node.transform.position[1] += getGroundOffset(node)
  return node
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
  rectArea: {
    color: '#ffffff',
    intensity: 6,
    target: [0, 0, 0],
    castShadow: false,
    width: 2,
    height: 1,
  },
}

/** 目录灯光 → 场景灯光节点；目录未提供的参数回退该类型默认值。 */
export function createLightNode(
  light: Pick<PublicLight, 'name' | 'kind' | 'config'>,
  position: [number, number, number],
): SceneNode {
  const defaults = LIGHT_DEFAULTS[light.kind]
  const { config } = light
  return {
    id: createSceneId('n'),
    type: 'light',
    name: light.name,
    parentId: null,
    transform: { position, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    light: {
      kind: light.kind,
      color: config.color ?? defaults.color,
      intensity: config.intensity ?? defaults.intensity,
      target: [0, 0, 0],
      castShadow: config.castShadow ?? defaults.castShadow,
      ...(config.distance !== null && config.distance !== undefined
        ? { distance: config.distance }
        : {}),
      ...(config.angle !== null && config.angle !== undefined ? { angle: config.angle } : {}),
      ...(config.penumbra !== null && config.penumbra !== undefined
        ? { penumbra: config.penumbra }
        : {}),
    },
    visible: true,
    locked: false,
  }
}

export interface CreateCameraNodeOptions {
  name: string
  position: [number, number, number]
  target: [number, number, number]
  kind: 'perspective' | 'orthographic'
  fov?: number
  near?: number
  far?: number
  zoom?: number
}

/** D9.3：从当前编辑器视角创建一台场景相机。 */
export function createCameraNode(options: CreateCameraNodeOptions): SceneNode {
  const { kind } = options
  return {
    id: createSceneId('cam'),
    type: 'camera',
    name: options.name,
    parentId: null,
    transform: { position: options.position, rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    camera: {
      kind,
      fov: Math.min(120, Math.max(10, options.fov ?? 35)),
      near: Math.max(0.001, options.near ?? 0.1),
      far: Math.max(1, options.far ?? 200),
      target: options.target,
      ...(kind === 'orthographic' ? { zoom: Math.max(0.01, options.zoom ?? 1) } : {}),
    },
    visible: true,
    locked: false,
  }
}

export interface AssetInstantiation {
  nodes: SceneNode[]
  rootId: string
  materials: Record<string, SceneMaterial>
}

/** 每次实例化都生成独立材质快照，避免不同素材实例/网格之间串改参数。 */
function resolveSceneMaterial(
  source: PublicMaterial | undefined,
  generated: Record<string, SceneMaterial>,
): string | null {
  if (!source) return null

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
  drop: [number, number, number]
  /** 原始几何按项目类型单位保存，入场景时换算为米；组合素材固定按米存储，不参与换算。 */
  unitScale: number
  /** 组合素材根节点落点默认贴地，可按需求关掉。 */
  ground?: boolean
}

/** 把后台素材转换为 Scene v1 节点；组合素材展开为 group + 子节点。 */
export function instantiateAsset(options: InstantiateAssetOptions): AssetInstantiation {
  const { asset, material, drop, unitScale } = options
  const generated: Record<string, SceneMaterial> = {}
  let presetMaterialId: string | null | undefined
  const getPresetMaterialId = () => {
    if (presetMaterialId === undefined) presetMaterialId = resolveSceneMaterial(material, generated)
    return presetMaterialId
  }

  if (asset.geometry.kind === 'primitive') {
    const root = createPrimitiveNode({
      shape: asset.geometry.shape,
      name: asset.name,
      position: drop,
      materialId: getPresetMaterialId(),
      unitScale,
      rotation: asset.geometry.shape === 'plane' ? [-0.7071068, 0, 0, 0.7071068] : undefined,
      geometry: asset.geometry,
    })

    if (!options.ground) root.transform.position[1] = drop[1]

    return { nodes: [root], rootId: root.id, materials: generated }
  }

  if (asset.geometry.kind === 'procedural') {
    const root = createProceduralNode({
      shape: asset.geometry.shape,
      name: asset.name,
      position: drop,
      materialId: getPresetMaterialId(),
      unitScale,
      geometry: asset.geometry,
    })

    if (!options.ground) root.transform.position[1] = drop[1]

    return { nodes: [root], rootId: root.id, materials: generated }
  }

  const idMap = new Map<string, string>()
  /** 同一素材内参数完全相同的节点材质只生成一份。 */
  const inlineMaterialIds = new Map<string, string>()

  const resolveInlineMaterial = (snapshot: CompositeNodeMaterial, nodeName: string): string => {
    const { name: inlineName, ...params } = snapshot
    const cacheKey = JSON.stringify(params)
    const cached = inlineMaterialIds.get(cacheKey)
    if (cached) return cached

    const id = createSceneId('mat')
    generated[id] = {
      name: (inlineName ?? nodeName).slice(0, 80),
      sourceMaterialId: null,
      ...params,
    }
    inlineMaterialIds.set(cacheKey, id)
    return id
  }

  for (const node of asset.geometry.nodes) {
    idMap.set(node.id, createSceneId('n'))
  }

  const rootNodes = asset.geometry.nodes.filter((node) => !node.parentId)
  /** 只有一个根节点时直接复用它，避免素材外壳与本根节点形成同名两层分组。 */
  const singleRootId = rootNodes.length === 1 ? idMap.get(rootNodes[0].id)! : null
  const wrapperId = singleRootId ?? createSceneId('n')

  const children: SceneNode[] = asset.geometry.nodes.map((node) => {
    const isSingleRoot = singleRootId !== null && !node.parentId
    const parentId = isSingleRoot
      ? null
      : node.parentId
        ? (idMap.get(node.parentId) ?? wrapperId)
        : wrapperId
    const transform = node.transform ?? createIdentityTransform()
    const position: [number, number, number] = isSingleRoot
      ? [
          transform.position[0] + drop[0],
          transform.position[1] + drop[1],
          transform.position[2] + drop[2],
        ]
      : transform.position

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
      geometry: node.geometry!,
      materialId: node.material
        ? resolveInlineMaterial(node.material, node.name)
        : getPresetMaterialId(),
      visible: node.visible ?? true,
      locked: false,
      castShadow: node.castShadow ?? true,
      receiveShadow: node.receiveShadow ?? true,
    }
  })

  if (singleRootId) return { nodes: children, rootId: singleRootId, materials: generated }

  const wrapper: SceneNode = {
    id: wrapperId,
    type: 'group',
    name: asset.name,
    parentId: null,
    transform: createIdentityTransform(drop),
    visible: true,
    locked: false,
  }
  return { nodes: [wrapper, ...children], rootId: wrapperId, materials: generated }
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

export type ImportedMaterialStrategy = 'preserve' | 'replace'

export interface CreateImportedModelOptions {
  template: ImportedModelTemplate
  modelId: string
  name: string
  drop: [number, number, number]
  materialStrategy: ImportedMaterialStrategy
  /** replace 或模型没有材质时使用的场景默认材质；缺省时自动生成。 */
  fallbackMaterialId?: string
}

export interface ImportedModelInstantiation {
  nodes: SceneNode[]
  rootId: string
  materials: Record<string, SceneMaterial>
}

/**
 * D12.4：把解析后的模型展开为 group + 子 mesh。
 * 子 mesh 通过 `{kind:'model', modelId, meshKey}` 引用不可变文件；变换在导入时
 * 固化为相对根组的本地矩阵，重新导入会得到新的 modelId。
 */
export function createImportedModelNodes(
  options: CreateImportedModelOptions,
): ImportedModelInstantiation {
  const rootId = createSceneId('n')
  const materials: Record<string, SceneMaterial> = {}
  const materialIds = new Map<string, string>()
  let fallbackMaterialId = options.fallbackMaterialId
  if (!fallbackMaterialId) {
    fallbackMaterialId = createSceneId('mat')
    materials[fallbackMaterialId] = {
      name: '默认灰',
      sourceMaterialId: null,
      ...DEFAULT_MATERIAL_PARAMS,
    }
  }
  const resolveMaterial = (materialKey: string | null): string => {
    if (!materialKey || options.materialStrategy === 'replace') {
      return fallbackMaterialId as string
    }
    const existing = materialIds.get(materialKey)
    if (existing) return existing
    const summary = options.template.materials.find((item) => item.key === materialKey)
    const id = createSceneId('mat')
    materials[id] = summary
      ? {
          name: summary.name.slice(0, 80),
          sourceMaterialId: null,
          ...DEFAULT_MATERIAL_PARAMS,
          baseColor: summary.baseColor,
          metalness: summary.metalness,
          roughness: summary.roughness,
          opacity: summary.opacity,
          emissive: summary.emissive,
          emissiveIntensity: summary.emissiveIntensity,
          side: summary.side,
        }
      : {
          name: '导入材质',
          sourceMaterialId: null,
          ...DEFAULT_MATERIAL_PARAMS,
        }
    materialIds.set(materialKey, id)
    return id
  }

  const root: SceneNode = {
    id: rootId,
    type: 'group',
    name: options.name.slice(0, 120),
    parentId: null,
    transform: createIdentityTransform(options.drop),
    visible: true,
    locked: false,
  }

  const children: SceneNode[] = options.template.meshes.map((mesh, index) => ({
    id: createSceneId('n'),
    type: 'mesh',
    name: (mesh.name || `mesh_${index + 1}`).slice(0, 120),
    parentId: rootId,
    transform: {
      position: mesh.position,
      rotation: mesh.rotation,
      scale: mesh.scale,
    },
    geometry: {
      kind: 'model',
      modelId: options.modelId,
      meshKey: mesh.key,
    },
    materialId: resolveMaterial(mesh.materialKey),
    visible: true,
    locked: false,
    castShadow: true,
    receiveShadow: true,
  }))

  return { nodes: [root, ...children], rootId, materials }
}

/** 自定义几何数值压缩到 5 位小数：保留视觉精度，显著缩小 Scene JSON。 */
function roundGeometryValue(value: number): number {
  return Math.round(value * 1e5) / 1e5
}

function attributeArray(
  geometry: THREE.BufferGeometry,
  name: 'position' | 'normal' | 'uv',
): number[] | null {
  const attribute = geometry.getAttribute(name)
  if (!attribute) return null
  const values: number[] = []
  for (let index = 0; index < attribute.array.length; index += 1) {
    values.push(roundGeometryValue(Number(attribute.array[index])))
  }
  return values
}

/**
 * M5-5：把 FBX 等本地解析出的模板直接转成自定义几何节点（不写模型文件/数据库）。
 *
 * 与 `createImportedModelNodes` 的差别只在几何来源：这里把 BufferGeometry 展开为
 * `{kind:'custom'}` 数组，保存/刷新/导出与编辑器内编辑完全一致。
 */
export function createLocalTemplateNodes(options: {
  template: Pick<ImportedModelTemplate, 'meshes' | 'materials'>
  name: string
  drop: [number, number, number]
  materialStrategy: ImportedMaterialStrategy
  fallbackMaterialId?: string
}): ImportedModelInstantiation {
  const rootId = createSceneId('n')
  const materials: Record<string, SceneMaterial> = {}
  const materialIds = new Map<string, string>()
  let fallbackMaterialId = options.fallbackMaterialId
  if (!fallbackMaterialId) {
    fallbackMaterialId = createSceneId('mat')
    materials[fallbackMaterialId] = {
      name: '默认灰',
      sourceMaterialId: null,
      ...DEFAULT_MATERIAL_PARAMS,
    }
  }
  const resolveMaterial = (materialKey: string | null): string => {
    if (!materialKey || options.materialStrategy === 'replace') {
      return fallbackMaterialId as string
    }
    const existing = materialIds.get(materialKey)
    if (existing) return existing
    const summary = options.template.materials.find((item) => item.key === materialKey)
    const id = createSceneId('mat')
    materials[id] = summary
      ? {
          name: summary.name.slice(0, 80),
          sourceMaterialId: null,
          ...DEFAULT_MATERIAL_PARAMS,
          baseColor: summary.baseColor,
          metalness: summary.metalness,
          roughness: summary.roughness,
          opacity: summary.opacity,
          emissive: summary.emissive,
          emissiveIntensity: summary.emissiveIntensity,
          side: summary.side,
        }
      : {
          name: '导入材质',
          sourceMaterialId: null,
          ...DEFAULT_MATERIAL_PARAMS,
        }
    materialIds.set(materialKey, id)
    return id
  }

  const root: SceneNode = {
    id: rootId,
    type: 'group',
    name: options.name.slice(0, 120),
    parentId: null,
    transform: createIdentityTransform(options.drop),
    visible: true,
    locked: false,
  }

  const children: SceneNode[] = []
  options.template.meshes.forEach((mesh, index) => {
    const positions = attributeArray(mesh.geometry, 'position')
    if (!positions || positions.length % 3 !== 0 || positions.length === 0) return
    const vertexCount = positions.length / 3
    const indexAttribute = mesh.geometry.getIndex()
    let indices: number[]
    if (indexAttribute) {
      indices = []
      for (let cursor = 0; cursor < indexAttribute.array.length; cursor += 1) {
        indices.push(Number(indexAttribute.array[cursor]))
      }
    } else {
      indices = Array.from({ length: vertexCount }, (_, vertex) => vertex)
    }
    if (indices.length === 0 || indices.length % 3 !== 0) return
    const normals = attributeArray(mesh.geometry, 'normal')
    const uvs = attributeArray(mesh.geometry, 'uv')
    const geometry: EditableGeometry = {
      kind: 'custom',
      positions,
      indices,
      ...(normals && normals.length === vertexCount * 3 ? { normals } : {}),
      ...(uvs && uvs.length === vertexCount * 2 ? { uvs } : {}),
      source: { kind: 'model', label: options.name.slice(0, 80) },
    } as unknown as EditableGeometry
    children.push({
      id: createSceneId('n'),
      type: 'mesh',
      name: (mesh.name || `mesh_${index + 1}`).slice(0, 120),
      parentId: rootId,
      transform: {
        position: mesh.position,
        rotation: mesh.rotation,
        scale: mesh.scale,
      },
      geometry,
      materialId: resolveMaterial(mesh.materialKey),
      visible: true,
      locked: false,
      castShadow: true,
      receiveShadow: true,
    })
  })

  return { nodes: [root, ...children], rootId, materials }
}
