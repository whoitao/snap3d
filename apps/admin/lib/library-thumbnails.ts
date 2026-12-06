'use client'

import { buildSceneGroup, parseScene, parseSceneV3, type Scene } from '@snap3d/scene'
import {
  ASSET_THUMBNAIL_MAX_BYTES,
  type EnvironmentView,
  type LightView,
  type MaterialView,
  type SceneTemplateView,
} from '@snap3d/shared'
import * as THREE from 'three'

import { resolveAdminModelGeometry } from './model-loader'
import { apiFetch } from './api'
import { storageUrl } from './storage'

/** C1.7：材质/环境/灯光/模板缩略图统一 180×120、≤32 KB 与编码阶梯。 */
const THUMBNAIL_WIDTH = 180
const THUMBNAIL_HEIGHT = 120
const MAX_BYTES = ASSET_THUMBNAIL_MAX_BYTES
const QUALITIES = [0.92, 0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25] as const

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
  for (const quality of QUALITIES) {
    const blob = await canvasToWebp(canvas, quality)
    if (blob.size <= MAX_BYTES) return blob
    smallest = blob.size
  }
  throw new Error(`缩略图压缩后仍超过 ${Math.round(MAX_BYTES / 1024)} KB（${smallest} B）`)
}

function createRenderer(
  width: number,
  height: number,
): {
  canvas: HTMLCanvasElement
  renderer: THREE.WebGLRenderer
} {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  })
  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  return { canvas, renderer }
}

function disposeObject(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const value = mesh.material
    const list = Array.isArray(value) ? value : value ? [value] : []
    for (const item of list) {
      for (const key of [
        'map',
        'normalMap',
        'roughnessMap',
        'aoMap',
        'metalnessMap',
        'emissiveMap',
        'alphaMap',
      ] as const) {
        const texture = (item as THREE.MeshStandardMaterial)[key]
        if (texture) texture.dispose()
      }
      item.dispose()
    }
  })
}

function gradientTexture(from: string, to: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 512
  const context = canvas.getContext('2d')
  if (context) {
    const gradient = context.createLinearGradient(0, 0, 0, 512)
    gradient.addColorStop(0, from)
    gradient.addColorStop(1, to)
    context.fillStyle = gradient
    context.fillRect(0, 0, 4, 512)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const TONE_MAPPING: Record<EnvironmentView['config']['toneMapping'], THREE.ToneMapping> = {
  ACESFilmic: THREE.ACESFilmicToneMapping,
  AgX: THREE.AgXToneMapping,
  Neutral: THREE.NeutralToneMapping,
  Linear: THREE.LinearToneMapping,
  Reinhard: THREE.ReinhardToneMapping,
  Cineon: THREE.CineonToneMapping,
}

function addStudioLights(scene: THREE.Scene, intensity = 1) {
  scene.add(new THREE.HemisphereLight('#ffffff', '#3d4652', 1.1 * intensity))
  const key = new THREE.DirectionalLight('#ffffff', 2.2 * intensity)
  key.position.set(2.5, 3, 2)
  scene.add(key)
  const rim = new THREE.DirectionalLight('#cfe0ff', 0.9 * intensity)
  rim.position.set(-2, 1.2, -2)
  scene.add(rim)
}

async function renderSceneToBlob(
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
): Promise<Blob> {
  const { canvas, renderer } = createRenderer(width, height)
  try {
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1
    renderer.render(scene, camera)
    return await encodeThumbnail(canvas)
  } finally {
    disposeObject(scene)
    renderer.dispose()
    renderer.forceContextLoss()
  }
}

async function loadTexture(
  path: string | null | undefined,
  repeat?: readonly [number, number],
): Promise<THREE.Texture | null> {
  if (!path) return null
  const url = storageUrl(path)
  if (!url) return null
  try {
    const texture = await new THREE.TextureLoader().loadAsync(url)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = THREE.RepeatWrapping
    if (repeat) texture.repeat.set(repeat[0], repeat[1])
    return texture
  } catch {
    return null
  }
}

/** 上传生成好的 WebP 缩略图，返回可写入 thumbnailUrl 的存储路径。 */
export async function uploadThumbnailBlob(blob: Blob, name: string): Promise<string> {
  const body = new FormData()
  body.append('file', new File([blob], `${name || 'thumbnail'}.webp`, { type: 'image/webp' }))
  const uploaded = await apiFetch<{ path: string }>('/v1/admin/uploads/thumbnail', {
    method: 'POST',
    body,
  })
  return uploaded.path
}

/** 材质球：180×120，中性影棚光，按材质贴图/颜色/粗糙度/金属度渲染。 */
export async function renderMaterialThumbnail(material: MaterialView): Promise<Blob> {
  const params = material.params
  const [map, normalMap, roughnessMap, aoMap, metalnessMap, emissiveMap, alphaMap] =
    await Promise.all([
      loadTexture(params.map, params.mapRepeat),
      loadTexture(params.normalMap),
      loadTexture(params.roughnessMap),
      loadTexture(params.aoMap),
      loadTexture(params.metalnessMap),
      loadTexture(params.emissiveMap),
      loadTexture(params.alphaMap),
    ])

  const transparent = params.opacity < 1 || (Boolean(alphaMap) && params.alphaTest <= 0)
  const side =
    params.side === 'front'
      ? THREE.FrontSide
      : params.side === 'back'
        ? THREE.BackSide
        : THREE.DoubleSide
  const meshMaterial = new THREE.MeshStandardMaterial({
    color: params.baseColor,
    metalness: params.metalness,
    roughness: params.roughness,
    opacity: params.opacity,
    transparent,
    emissive: params.emissive,
    emissiveIntensity: params.emissiveIntensity,
    side,
    depthWrite: !transparent,
    flatShading: params.flatShading,
    alphaTest: params.alphaTest,
    map,
    normalMap,
    normalScale: new THREE.Vector2(params.normalScale[0], params.normalScale[1]),
    roughnessMap,
    aoMap,
    metalnessMap,
    emissiveMap,
    alphaMap,
  })

  const scene = new THREE.Scene()
  scene.background = gradientTexture('#14181f', '#2b333d')
  addStudioLights(scene)

  const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), meshMaterial)
  scene.add(sphere)

  const camera = new THREE.PerspectiveCamera(34, THUMBNAIL_WIDTH / THUMBNAIL_HEIGHT, 0.01, 100)
  camera.position.set(0, 0.12, 3.15)
  camera.lookAt(0, 0, 0)

  return renderSceneToBlob(scene, camera, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)
}

/** 环境预设：180×120，背景/曝光/色调/灯光与配置一致，三件中性几何做参照。 */
export async function renderEnvironmentThumbnail(environment: EnvironmentView): Promise<Blob> {
  const config = environment.config
  const scene = new THREE.Scene()
  scene.background =
    config.background.type === 'gradient'
      ? gradientTexture(config.background.from, config.background.to)
      : new THREE.Color(config.background.color)

  for (const light of config.lights) {
    switch (light.kind) {
      case 'ambient':
        scene.add(new THREE.AmbientLight(light.color, light.intensity))
        break
      case 'hemisphere': {
        scene.add(new THREE.HemisphereLight(light.color, '#3d4652', light.intensity))
        break
      }
      case 'point': {
        const point = new THREE.PointLight(light.color, light.intensity, 25)
        point.position.set(...light.position)
        scene.add(point)
        break
      }
      case 'spot': {
        const spot = new THREE.SpotLight(light.color, light.intensity, 25, Math.PI / 6, 0.3, 2)
        spot.position.set(...light.position)
        scene.add(spot)
        break
      }
      case 'directional':
      default: {
        const directional = new THREE.DirectionalLight(light.color, light.intensity)
        directional.position.set(...light.position)
        scene.add(directional)
        break
      }
    }
  }

  if (config.ground) {
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(4.5, 64),
      new THREE.MeshStandardMaterial({ color: '#2a3138', roughness: 0.92, metalness: 0 }),
    )
    ground.rotation.x = -Math.PI / 2
    scene.add(ground)
  }

  const neutral = new THREE.MeshStandardMaterial({
    color: '#c9ced6',
    roughness: 0.42,
    metalness: 0.08,
  })
  const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.55, 64, 48), neutral)
  sphere.position.set(-0.85, 0.55, 0)
  scene.add(sphere)

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), neutral.clone())
  box.position.set(0.05, 0.4, -0.15)
  box.rotation.y = Math.PI / 6
  scene.add(box)

  const torus = new THREE.Mesh(new THREE.TorusKnotGeometry(0.32, 0.11, 96, 16), neutral.clone())
  torus.position.set(0.95, 0.5, 0.05)
  scene.add(torus)

  const { canvas, renderer } = createRenderer(THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)
  try {
    renderer.toneMapping = TONE_MAPPING[config.toneMapping]
    renderer.toneMappingExposure = config.exposure
    const camera = new THREE.PerspectiveCamera(40, THUMBNAIL_WIDTH / THUMBNAIL_HEIGHT, 0.01, 100)
    camera.position.set(2.4, 1.9, 3.4)
    camera.lookAt(0, 0.45, 0)
    renderer.render(scene, camera)
    return await encodeThumbnail(canvas)
  } finally {
    disposeObject(scene)
    renderer.dispose()
    renderer.forceContextLoss()
  }
}

/** 灯光预设：180×120，深色空间里一枚中性球体，直观展示颜色/强度/范围。 */
export async function renderLightThumbnail(light: LightView): Promise<Blob> {
  const scene = new THREE.Scene()
  scene.background = new THREE.Color('#0d1420')

  switch (light.kind) {
    case 'ambient':
      scene.add(new THREE.AmbientLight(light.config.color, light.config.intensity))
      break
    case 'hemisphere':
      scene.add(new THREE.HemisphereLight(light.config.color, '#3d4652', light.config.intensity))
      break
    case 'point': {
      const point = new THREE.PointLight(
        light.config.color,
        light.config.intensity,
        light.config.distance ?? 0,
        2,
      )
      point.position.set(1.8, 2.2, 1.8)
      scene.add(point)
      break
    }
    case 'spot': {
      const spot = new THREE.SpotLight(
        light.config.color,
        light.config.intensity,
        light.config.distance ?? 0,
        light.config.angle ?? Math.PI / 6,
        light.config.penumbra ?? 0.3,
        2,
      )
      spot.position.set(1.8, 2.6, 1.8)
      spot.target.position.set(0, 0.9, 0)
      scene.add(spot)
      scene.add(spot.target)
      break
    }
    case 'directional':
    default: {
      const directional = new THREE.DirectionalLight(light.config.color, light.config.intensity)
      directional.position.set(2.4, 3, 2.2)
      scene.add(directional)
      break
    }
  }

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4, 64),
    new THREE.MeshStandardMaterial({ color: '#20252c', roughness: 0.95 }),
  )
  floor.rotation.x = -Math.PI / 2
  scene.add(floor)

  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.9, 96, 64),
    new THREE.MeshStandardMaterial({ color: '#d4d8de', roughness: 0.48, metalness: 0.05 }),
  )
  sphere.position.set(0, 0.9, 0)
  scene.add(sphere)

  const camera = new THREE.PerspectiveCamera(40, THUMBNAIL_WIDTH / THUMBNAIL_HEIGHT, 0.01, 100)
  camera.position.set(2.2, 1.8, 2.8)
  camera.lookAt(0, 0.8, 0)

  return renderSceneToBlob(scene, camera, THUMBNAIL_WIDTH, THUMBNAIL_HEIGHT)
}

/** 场景模板：180×120，场景几何按 3:2 取景；空场景给单位立方体占位。 */
export async function renderSceneTemplateThumbnail(template: SceneTemplateView): Promise<Blob> {
  const parsed =
    template.schemaVersion === 3 ? parseSceneV3(template.scene) : parseScene(template.scene)
  if (parsed.success === false) {
    throw new Error(parsed.issues[0]?.message ?? '模板场景无效')
  }

  const scene = parsed.data as unknown as Scene
  const built = await buildSceneGroup(scene, {
    includeLights: false,
    includeCameras: false,
    resolveModel: resolveAdminModelGeometry,
  })

  const canvasWidth = THUMBNAIL_WIDTH
  const canvasHeight = THUMBNAIL_HEIGHT
  const { canvas, renderer } = createRenderer(canvasWidth, canvasHeight)
  const threeScene = new THREE.Scene()

  try {
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1
    threeScene.background = gradientTexture('#0d1420', '#1c2a3a')
    addStudioLights(threeScene)

    const box = new THREE.Box3().setFromObject(built.group)
    if (box.isEmpty()) {
      const placeholder = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshStandardMaterial({ color: '#c9ced6', roughness: 0.5 }),
      )
      placeholder.position.y = 0.5
      built.group.add(placeholder)
      box.setFromObject(built.group)
    }
    const size = box.getSize(new THREE.Vector3())
    const center = box.getCenter(new THREE.Vector3())
    built.group.position.sub(center)

    const fov = 40
    const camera = new THREE.PerspectiveCamera(fov, canvasWidth / canvasHeight, 0.01, 1000)
    const radius = Math.max(size.length() / 2, 0.1)
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(fov / 2))) * 1.12
    camera.position.set(0.82, 0.55, 1).normalize().multiplyScalar(distance)
    camera.near = Math.max(distance / 1000, 0.001)
    camera.far = distance * 20
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()

    threeScene.add(built.group)
    renderer.render(threeScene, camera)
    return await encodeThumbnail(canvas)
  } finally {
    threeScene.remove(built.group)
    built.group.traverse((object) => {
      const mesh = object as THREE.Mesh
      const value = mesh.material
      const list = Array.isArray(value) ? value : value ? [value] : []
      for (const item of list) item.dispose()
    })
    built.dispose()
    disposeObject(threeScene)
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
