import {
  applyBackgroundIntensity,
  buildSceneGroup,
  createDefaultScene,
  getNode,
  normalizeSceneBackground,
  resolveRenderProfile,
  sceneV3RenderOverrides,
  type RenderProfile,
  type RenderProfileLight,
  type Scene,
  type SceneBackground,
  type SceneV3Presentation,
} from '@snap3d/scene'
import {
  ASSET_THUMBNAIL_MAX_BYTES,
  type AssetGeometry,
  type PublicEnvironment,
  type PublicMaterial,
} from '@snap3d/shared'
import * as THREE from 'three'
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js'
import {
  BloomEffect,
  DepthOfFieldEffect,
  EffectComposer,
  EffectPass,
  NormalPass,
  RenderPass,
  SMAAEffect,
  SSAOEffect,
  ToneMappingEffect,
  VignetteEffect,
  type Effect,
} from 'postprocessing'

import { instantiateAsset } from '../components/editor/scene-factory'
import { ExposureEffect, TONE_MAPPING_MODES } from './post-fx'
import { resolveModelGeometry } from './model-loader'
import { resolveSceneTextures } from './storage'

export interface RenderThumbnailOptions {
  /** 与编辑器/分享页一致的预设目录，决定环境灯组。 */
  environments?: readonly PublicEnvironment[]
  /** v3 展示字段；缺省时按 v2/默认渲染，用于历史素材与旧草稿。 */
  presentation?: SceneV3Presentation
  width?: number
  height?: number
}

export interface RenderAssetThumbnailOptions extends RenderThumbnailOptions {
  /** 目录材质；组合素材通常内联材质，可不传。 */
  material?: PublicMaterial
  /** 普通素材几何按项目类型单位保存；组合素材固定为米。 */
  unitScale?: number
  name?: string
}

/** 封面/素材缩略图统一 180×120、≤32 KB。 */
const DEFAULT_WIDTH = 180
const DEFAULT_HEIGHT = 120
const THUMBNAIL_QUALITIES = [0.92, 0.85, 0.75, 0.65, 0.55, 0.45, 0.35, 0.25] as const

function canvasToWebp(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('缩略图编码失败'))),
      'image/webp',
      quality,
    )
  })
}

/** 按质量阶梯编码，保证体积不超过共享上限。 */
async function encodeThumbnail(canvas: HTMLCanvasElement): Promise<Blob> {
  let smallest = 0
  for (const quality of THUMBNAIL_QUALITIES) {
    const blob = await canvasToWebp(canvas, quality)
    if (blob.size <= ASSET_THUMBNAIL_MAX_BYTES) return blob
    smallest = blob.size
  }
  throw new Error(
    `缩略图压缩后仍超过 ${Math.round(ASSET_THUMBNAIL_MAX_BYTES / 1024)} KB（${smallest} B）`,
  )
}

const TONE_MAPPING: Record<RenderProfile['environment']['toneMapping'], THREE.ToneMapping> = {
  ACESFilmic: THREE.ACESFilmicToneMapping,
  AgX: THREE.AgXToneMapping,
  Neutral: THREE.NeutralToneMapping,
  Linear: THREE.LinearToneMapping,
  Reinhard: THREE.ReinhardToneMapping,
  Cineon: THREE.CineonToneMapping,
}

/**
 * A7：编辑器侧离屏封面渲染。
 *
 * 复用 A2 RenderProfile（灯光/背景/曝光/色调/地面/雾）与 A4 的几何/材质构建，
 * 固定 180×120、DPR=1 输出 WebP，并按质量阶梯压到 32 KB 以内。
 * 与实时画布的唯一差别是不开启阴影，避免发布时再付一次阴影贴图开销。
 */
export async function renderSceneThumbnail(
  scene: Scene,
  options: RenderThumbnailOptions = {},
): Promise<Blob> {
  const width = options.width ?? DEFAULT_WIDTH
  const height = options.height ?? DEFAULT_HEIGHT
  const presentation = options.presentation
  const profile = resolveRenderProfile(
    scene,
    { environments: options.environments ?? [] },
    presentation ? sceneV3RenderOverrides(presentation) : {},
  )

  // 材质贴图在库里是相对路径，离屏 TextureLoader 需要绝对公开 URL。
  const built = await buildSceneGroup(resolveSceneTextures(scene), {
    includeLights: false,
    includeCameras: false,
    materialEnvMapIntensity: presentation?.materialEnvMapIntensity,
    resolveModel: resolveModelGeometry,
  })

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  })
  const backgroundTexture = new THREE.Texture()
  let environmentTarget: THREE.WebGLRenderTarget | null = null
  let environmentSource: THREE.Texture | null = null

  try {
    renderer.setPixelRatio(1)
    renderer.setSize(width, height, false)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping =
      TONE_MAPPING[profile.environment.toneMapping] ?? THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = profile.environment.exposure

    const root = new THREE.Scene()
    applyBackground(root, profile.background, backgroundTexture)
    applyFog(root, profile)
    applyLights(root, profile.lights)
    if (profile.ground.enabled) applyGround(root, profile)

    // D10.4：封面与编辑器/分享页共用同一份 HDRI 环境反射。
    if (profile.environment.environmentMapUrl) {
      const loader = new RGBELoader()
      environmentSource = await loader.loadAsync(profile.environment.environmentMapUrl)
      const pmrem = new THREE.PMREMGenerator(renderer)
      environmentTarget = pmrem.fromEquirectangular(environmentSource)
      root.environment = environmentTarget.texture
      root.environmentIntensity = profile.environment.environmentIntensity
      environmentSource.dispose()
      environmentSource = null
      pmrem.dispose()
    }

    const camera = createCamera(scene, profile, built.group, width / height)
    root.add(built.group)
    renderWithPostProcessing(root, camera, renderer, profile, width, height)

    return await encodeThumbnail(canvas)
  } finally {
    built.group.traverse((object) => {
      const mesh = object as THREE.Mesh
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : mesh.material
          ? [mesh.material]
          : []
      for (const material of materials) {
        const standard = material as THREE.MeshStandardMaterial
        standard.map?.dispose()
        standard.normalMap?.dispose()
        standard.roughnessMap?.dispose()
      }
    })
    built.dispose()
    backgroundTexture.dispose()
    environmentSource?.dispose()
    environmentTarget?.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}

/**
 * C2：素材缩略图。与项目封面共用同一离屏管线与 RenderProfile，
 * 背景/灯光/地面/取景保持视觉一致；Node 环境无法执行 WebGL，只能在浏览器里调用。
 */
export async function renderAssetThumbnail(
  geometry: AssetGeometry,
  options: RenderAssetThumbnailOptions = {},
): Promise<Blob> {
  const base = createDefaultScene({ projectType: 'generic' })
  const asset = {
    id: 'asset-preview',
    key: 'asset.preview',
    projectTypeId: null,
    category: '',
    name: options.name ?? 'Asset',
    description: null,
    kind: geometry.kind,
    geometry,
    materialId: options.material?.id ?? null,
    thumbnailUrl: null,
    triangleCount: null,
    familyKey: null,
    variantParams: {},
    tags: [],
    sortOrder: 0,
    locale: 'en-US',
    translated: false,
  }
  const instantiated = instantiateAsset({
    asset,
    material: options.material,
    drop: [0, 0, 0],
    unitScale: options.unitScale ?? 1,
  })

  const scene: Scene = {
    ...base,
    nodes: [...instantiated.nodes, ...base.nodes.filter((node) => node.type === 'camera')],
    materials: { ...base.materials, ...instantiated.materials },
    // 关闭激活相机，让封面管线按实际几何自动取景。
    editor: { ...base.editor, activeCameraId: null },
  }

  return renderSceneThumbnail(scene, options)
}

/** 把离屏渲染结果转成可用于 JSON 请求的 data URL。 */
export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = reader.result
      if (typeof result === 'string') resolve(result)
      else reject(new Error('缩略图读取失败'))
    }
    reader.onerror = () => reject(reader.error ?? new Error('缩略图读取失败'))
    reader.readAsDataURL(blob)
  })
}

function applyBackground(
  root: THREE.Scene,
  background: RenderProfile['background'],
  allocated: THREE.Texture,
) {
  const value = applyBackgroundIntensity(
    normalizeSceneBackground(background as SceneBackground, background),
    background.intensity,
  )

  if (value.type !== 'gradient') {
    root.background = new THREE.Color(value.color)
    return
  }

  const canvas = document.createElement('canvas')
  canvas.width = 2
  canvas.height = 256
  const context = canvas.getContext('2d')
  if (!context) {
    root.background = new THREE.Color(value.color)
    return
  }

  const gradient = context.createLinearGradient(0, 0, 0, canvas.height)
  gradient.addColorStop(0, value.from)
  gradient.addColorStop(1, value.to)
  context.fillStyle = gradient
  context.fillRect(0, 0, canvas.width, canvas.height)

  allocated.image = canvas
  allocated.colorSpace = THREE.SRGBColorSpace
  allocated.needsUpdate = true
  root.background = allocated
}

function applyFog(root: THREE.Scene, profile: RenderProfile) {
  const fog = profile.fog
  if (!fog.enabled) return
  root.fog =
    fog.type === 'exponential'
      ? new THREE.FogExp2(fog.color, fog.density)
      : new THREE.Fog(fog.color, fog.near, fog.far)
}

function applyLights(root: THREE.Scene, lights: RenderProfileLight[]) {
  for (const entry of lights) {
    const color = entry.color
    if (entry.kind === 'ambient') {
      root.add(new THREE.AmbientLight(color, entry.intensity))
      continue
    }
    if (entry.kind === 'hemisphere') {
      root.add(new THREE.HemisphereLight(color, entry.groundColor, entry.intensity))
      continue
    }

    let light: THREE.DirectionalLight | THREE.PointLight | THREE.SpotLight
    if (entry.kind === 'point') {
      light = new THREE.PointLight(color, entry.intensity, entry.distance ?? 0, 2)
    } else if (entry.kind === 'spot') {
      light = new THREE.SpotLight(
        color,
        entry.intensity,
        entry.distance ?? 0,
        entry.angle ?? Math.PI / 6,
        entry.penumbra ?? 0.3,
        2,
      )
    } else {
      light = new THREE.DirectionalLight(color, entry.intensity)
    }

    light.position.fromArray(entry.position)
    if (light instanceof THREE.DirectionalLight || light instanceof THREE.SpotLight) {
      const target = new THREE.Object3D()
      target.position.fromArray(entry.target)
      root.add(target)
      light.target = target
    }
    root.add(light)
  }
}

/**
 * D11.5：封面输出与编辑器共用同一后处理配置。
 * 未启用时不额外建 composer，保持导出开销不变。
 */
function renderWithPostProcessing(
  root: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  renderer: THREE.WebGLRenderer,
  profile: RenderProfile,
  width: number,
  height: number,
) {
  const config = profile.postProcessing
  const effects = config.enabled ? config.effects.filter((effect) => effect.enabled) : []
  if (effects.length === 0) {
    renderer.render(root, camera)
    return
  }

  const composer = new EffectComposer(renderer, {
    frameBufferType: THREE.HalfFloatType,
    multisampling: config.quality === 'high' ? 8 : config.quality === 'medium' ? 4 : 0,
  })
  composer.setSize(width, height)
  composer.addPass(new RenderPass(root, camera))

  const needsNormal = effects.some((effect) => effect.type === 'ssao')
  const normalPass = needsNormal ? new NormalPass() : null
  if (normalPass) composer.addPass(normalPass)

  const instances: Effect[] = [new ExposureEffect({ exposure: profile.environment.exposure })]
  for (const effect of effects) {
    if (effect.type === 'bloom') {
      instances.push(
        new BloomEffect({
          intensity: effect.intensity,
          luminanceThreshold: effect.luminanceThreshold,
          luminanceSmoothing: effect.luminanceSmoothing,
        }),
      )
    } else if (effect.type === 'ssao' && normalPass) {
      instances.push(
        new SSAOEffect(camera, normalPass.texture, {
          radius: Math.min(1, effect.radius),
          intensity: effect.intensity,
          samples: config.quality === 'high' ? 32 : config.quality === 'medium' ? 16 : 8,
        }),
      )
    } else if (effect.type === 'dof') {
      instances.push(
        new DepthOfFieldEffect(camera, {
          focusDistance: Math.max(0.01, effect.focusDistance * 100),
          focusRange: Math.max(0.01, effect.focalLength * 100),
          bokehScale: effect.bokehScale,
        }),
      )
    } else if (effect.type === 'vignette') {
      instances.push(new VignetteEffect({ offset: effect.offset, darkness: effect.darkness }))
    } else if (effect.type === 'smaa') {
      instances.push(new SMAAEffect())
    }
  }

  instances.push(
    new ToneMappingEffect({ mode: TONE_MAPPING_MODES[profile.environment.toneMapping] }),
  )

  if (instances.length > 0) composer.addPass(new EffectPass(camera, ...instances))
  composer.render(0)
  composer.dispose()
}

function applyGround(root: THREE.Scene, profile: RenderProfile) {
  const ground = profile.ground
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(ground.size, ground.size),
    new THREE.MeshStandardMaterial({
      color: ground.color,
      roughness: ground.roughness,
      metalness: ground.metalness,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = -0.002
  root.add(mesh)
}

/**
 * 优先使用场景激活相机；没有相机时按包围球自动取景，
 * 保证任何场景都能得到可辨识的封面。
 */
function createCamera(
  scene: Scene,
  profile: RenderProfile,
  group: THREE.Group,
  aspect: number,
): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(
    profile.camera.fov,
    aspect,
    Math.max(profile.camera.near, 0.01),
    Math.max(profile.camera.far, 100),
  )

  const active = getNode(scene, scene.editor.activeCameraId)
  if (active?.type === 'camera') {
    camera.position.fromArray(profile.camera.position)
    camera.lookAt(new THREE.Vector3().fromArray(profile.camera.target))
    return camera
  }

  const box = new THREE.Box3()
  group.traverseVisible((object) => {
    if ((object as THREE.Mesh).isMesh) box.expandByObject(object)
  })
  if (box.isEmpty()) {
    camera.position.fromArray(profile.camera.position)
    camera.lookAt(new THREE.Vector3().fromArray(profile.camera.target))
    return camera
  }

  const sphere = box.getBoundingSphere(new THREE.Sphere())
  const radius = Math.max(sphere.radius, 0.5)
  const fov = THREE.MathUtils.degToRad(profile.camera.fov)
  const distance = (radius / Math.sin(fov / 2)) * 1.25
  const direction = new THREE.Vector3(1, 0.55, 1).normalize()
  camera.position.copy(sphere.center).addScaledVector(direction, distance)
  camera.lookAt(sphere.center)
  // 自动取景可能比场景默认 far 更远，放宽裁剪面避免大模型被截断。
  camera.far = Math.max(camera.far, distance + radius * 4)
  camera.updateProjectionMatrix()
  return camera
}
