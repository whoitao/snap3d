import {
  buildSceneGroup,
  createDefaultMaterial,
  createDefaultScene,
  type Scene,
  type SceneMaterial,
  type SceneNode,
} from '@snap3d/scene'
import { ASSET_THUMBNAIL_MAX_BYTES, type AssetModelView, type MaterialView } from '@snap3d/shared'
import * as THREE from 'three'

import { resolveAdminModelGeometry } from './model-loader'
import { storageUrl } from './storage'

const THUMBNAIL_WIDTH = 180
const THUMBNAIL_HEIGHT = 120
const THUMBNAIL_MAX_BYTES = ASSET_THUMBNAIL_MAX_BYTES
const THUMBNAIL_QUALITIES = [0.92, 0.85, 0.75, 0.65, 0.55, 0.45] as const
const PREVIEW_FOV = 35

function canvasToWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('缩略图编码失败'))),
      'image/webp',
      quality,
    )
  })
}

async function encodeThumbnail(canvas: HTMLCanvasElement): Promise<Blob> {
  let smallest = 0
  for (const quality of THUMBNAIL_QUALITIES) {
    const blob = await canvasToWebp(canvas, quality)
    if (blob.size <= THUMBNAIL_MAX_BYTES) return blob
    smallest = blob.size
  }
  throw new Error(
    `缩略图压缩后仍超过 ${Math.round(THUMBNAIL_MAX_BYTES / 1024)} KB（${smallest} B）`,
  )
}

function resolveMaterialParams(material: MaterialView): SceneMaterial {
  const params = { ...material.params }
  for (const channel of [
    'map',
    'normalMap',
    'roughnessMap',
    'aoMap',
    'metalnessMap',
    'emissiveMap',
    'alphaMap',
  ] as const) {
    const value = params[channel]
    if (value) params[channel] = storageUrl(value) ?? value
  }
  return {
    name: material.name.slice(0, 80) || 'Preview material',
    sourceMaterialId: null,
    ...params,
  }
}

/** 把 asset_models manifest 拼成只读组合场景：每个 mesh 一个节点，保留世界变换。 */
function buildModelScene(model: AssetModelView, material: MaterialView | undefined): Scene {
  const scene = createDefaultScene({ projectType: 'generic' })
  const materials: Record<string, SceneMaterial> = {}
  const nodes: SceneNode[] = []

  const materialId = 'mat_modelpreview'
  materials[materialId] = material ? resolveMaterialParams(material) : createDefaultMaterial()

  const sourceNodes = model.manifest.nodes.length
    ? model.manifest.nodes
    : [
        {
          meshKey: 'mesh_1',
          name: model.name,
          position: [0, 0, 0] as [number, number, number],
          rotation: [0, 0, 0, 1] as [number, number, number, number],
          scale: [1, 1, 1] as [number, number, number],
          triangleCount: model.triangleCount,
        },
      ]

  sourceNodes.forEach((node, index) => {
    nodes.push({
      id: `n_model${index}`,
      type: 'mesh',
      name: node.name || model.name,
      parentId: null,
      transform: {
        position: node.position,
        rotation: node.rotation,
        scale: node.scale,
      },
      geometry: { kind: 'model', modelId: model.id, meshKey: node.meshKey },
      materialId,
      visible: true,
      locked: false,
      castShadow: true,
      receiveShadow: true,
    })
  })

  return { ...scene, materials, nodes, editor: { ...scene.editor, activeCameraId: null } }
}

/**
 * C1.3：模型素材封面。固定 180×120、深色背景，按质量阶梯压到 32 KB 以内；
 * 仅浏览器调用（WebGL 离屏渲染）。
 */
export async function renderAssetModelThumbnail(
  model: AssetModelView,
  material?: MaterialView,
): Promise<Blob> {
  const built = await buildSceneGroup(buildModelScene(model, material), {
    includeLights: false,
    includeCameras: false,
    resolveModel: resolveAdminModelGeometry,
  })

  const canvas = document.createElement('canvas')
  canvas.width = THUMBNAIL_WIDTH
  canvas.height = THUMBNAIL_HEIGHT
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  })

  try {
    renderer.setPixelRatio(1)
    renderer.setSize(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#0d1420')
    scene.add(new THREE.HemisphereLight('#ffffff', '#3d4652', 1.6))
    const key = new THREE.DirectionalLight('#ffffff', 2.4)
    key.position.set(2.5, 3, 2)
    scene.add(key)
    const fill = new THREE.DirectionalLight('#cfe0ff', 0.8)
    fill.position.set(-2, 1, -2)
    scene.add(fill)

    const box = new THREE.Box3().setFromObject(built.group)
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1))
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    built.group.position.sub(center)

    const camera = new THREE.PerspectiveCamera(
      PREVIEW_FOV,
      THUMBNAIL_WIDTH / THUMBNAIL_HEIGHT,
      0.01,
      1000,
    )
    const radius = Math.max(size.length() / 2, 0.1)
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(PREVIEW_FOV / 2))) * 1.15
    camera.position.set(0.78, 0.52, 1).normalize().multiplyScalar(distance)
    camera.near = Math.max(distance / 1000, 0.001)
    camera.far = distance * 20
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()

    scene.add(built.group)
    renderer.render(scene, camera)

    return await encodeThumbnail(canvas)
  } finally {
    built.group.traverse((object) => {
      const mesh = object as THREE.Mesh
      const value = mesh.material
      const list = Array.isArray(value) ? value : value ? [value] : []
      for (const item of list) {
        item.dispose()
      }
    })
    built.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
