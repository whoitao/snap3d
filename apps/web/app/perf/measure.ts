import { buildSceneGroup, exportSceneToGlb, type RenderProfile, type Scene } from '@snap3d/scene'
import * as THREE from 'three'

/**
 * 导出耗时采样：与编辑器导出共用 `exportSceneToGlb`，PNG 用独立离屏渲染器
 * 在 1920×1080 渲染一帧后编码，避免影响前面测得的帧率。
 */

const TONE_MAPPING: Record<RenderProfile['environment']['toneMapping'], THREE.ToneMapping> = {
  ACESFilmic: THREE.ACESFilmicToneMapping,
  AgX: THREE.AgXToneMapping,
  Neutral: THREE.NeutralToneMapping,
  Linear: THREE.LinearToneMapping,
  Reinhard: THREE.ReinhardToneMapping,
  Cineon: THREE.CineonToneMapping,
}

export interface ExportMeasurement {
  ms: number
  bytes: number
}

export interface PngMeasurement extends ExportMeasurement {
  width: number
  height: number
}

export async function measureGlbExport(
  scene: Scene,
  profile: RenderProfile,
): Promise<ExportMeasurement> {
  const started = performance.now()
  const bytes = await exportSceneToGlb(scene, {
    profile,
    includeLights: true,
    includeCameras: true,
  })
  return { ms: performance.now() - started, bytes: bytes.byteLength }
}

export async function measurePngExport(
  scene: Scene,
  profile: RenderProfile,
): Promise<PngMeasurement> {
  const width = 1920
  const height = 1080
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  })

  renderer.setPixelRatio(1)
  renderer.setSize(width, height, false)
  renderer.shadowMap.enabled = profile.shadows.enabled
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = TONE_MAPPING[profile.environment.toneMapping]
  renderer.toneMappingExposure = profile.environment.exposure
  renderer.setClearColor(profile.background.color, 1)

  const built = await buildSceneGroup(scene, { includeLights: true, includeCameras: false })

  const groundGeometry = new THREE.PlaneGeometry(profile.ground.size, profile.ground.size)
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: profile.ground.color,
    roughness: profile.ground.roughness,
    metalness: profile.ground.metalness,
  })
  const ground = new THREE.Mesh(groundGeometry, groundMaterial)
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  built.group.add(ground)

  const camera = new THREE.PerspectiveCamera(
    profile.camera.fov,
    width / height,
    profile.camera.near,
    profile.camera.far,
  )
  camera.position.fromArray(profile.camera.position)
  camera.lookAt(new THREE.Vector3().fromArray(profile.camera.target))

  try {
    const started = performance.now()
    renderer.render(built.group, camera)
    const blob = await new Promise<Blob | null>((resolve) => {
      renderer.domElement.toBlob(resolve, 'image/png')
    })
    return {
      ms: performance.now() - started,
      bytes: blob?.size ?? 0,
      width,
      height,
    }
  } finally {
    groundGeometry.dispose()
    groundMaterial.dispose()
    built.dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
