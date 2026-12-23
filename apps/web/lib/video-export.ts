import { ArrayBufferTarget, Muxer } from 'mp4-muxer'
import * as THREE from 'three'

import {
  applyColorToMaterial,
  buildSceneGroup,
  cameraCutAt,
  createExplodePoseRuntime,
  explodeVideoProgress,
  getNode,
  sampleSceneAnimation,
  type ExplodeExportMode,
  type ExplodePoseRuntime,
  type ModelGeometry,
  type RenderProfile,
  type RenderProfileLight,
  type Scene,
  type SceneAnimation,
} from '@snap3d/scene'

/**
 * M5-4：MP4 / WebM 视频导出。
 *
 * - 优先 WebCodecs（H.264）→ mp4-muxer 封装 MP4；不支持时降级 MediaRecorder 输出 WebM；
 * - 离屏 WebGLRenderer + `buildSceneGroup` 复用 GLB 导出的同一棵场景树；
 * - 逐帧固定步长采样动画（与编辑器/分享页同一个采样器），不用 rAF，保证帧时间确定；
 * - 取消时释放编码器、渲染器与几何，避免长时间导出泄漏。
 */

export const VIDEO_LIMITS = Object.freeze({
  maxDuration: 30,
  minDuration: 0.5,
  maxWidth: 1920,
  maxHeight: 1080,
  maxFps: 60,
  defaultFps: 30,
  defaultBitrate: 8_000_000,
})

export class VideoExportCancelled extends Error {
  constructor() {
    super('video_export_cancelled')
    this.name = 'VideoExportCancelled'
  }
}

export interface VideoExportProgress {
  frame: number
  total: number
  ratio: number
}

export interface VideoExportOptions {
  scene: Scene
  profile: RenderProfile
  animation?: SceneAnimation
  /** 视频时长（秒）；超过动画时长时动画保持最后一帧。 */
  duration: number
  fps: number
  width: number
  height: number
  bitrate: number
  materialEnvMapIntensity?: Record<string, number>
  /** M3：拆解导出姿态；animation 随视频时间 0→1 播放，默认 assembly。 */
  explodeMode?: ExplodeExportMode
  resolveModel?: (geometry: ModelGeometry) => Promise<THREE.BufferGeometry | null>
  onProgress?: (progress: VideoExportProgress) => void
  signal?: AbortSignal
}

export interface VideoExportResult {
  blob: Blob
  extension: 'mp4' | 'webm'
  /** WebCodecs 不可用时为 true，UI 需提示降级。 */
  fallback: boolean
}

function assertNotAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new VideoExportCancelled()
}

function clampVideoOptions(options: VideoExportOptions) {
  const duration = Math.min(
    VIDEO_LIMITS.maxDuration,
    Math.max(VIDEO_LIMITS.minDuration, options.duration),
  )
  const fps = Math.min(VIDEO_LIMITS.maxFps, Math.max(1, Math.round(options.fps)))
  const width = Math.min(VIDEO_LIMITS.maxWidth, Math.max(160, Math.round(options.width / 2) * 2))
  const height = Math.min(VIDEO_LIMITS.maxHeight, Math.max(90, Math.round(options.height / 2) * 2))
  return { duration, fps, width, height }
}

function createProfileLight(light: RenderProfileLight): THREE.Light {
  switch (light.kind) {
    case 'ambient':
      return new THREE.AmbientLight(light.color, light.intensity)
    case 'hemisphere':
      return new THREE.HemisphereLight(light.color, light.groundColor, light.intensity)
    case 'directional': {
      const item = new THREE.DirectionalLight(light.color, light.intensity)
      item.position.fromArray(light.position)
      item.target.position.fromArray(light.target)
      return item
    }
    case 'point': {
      const item = new THREE.PointLight(light.color, light.intensity, light.distance ?? 0)
      item.position.fromArray(light.position)
      return item
    }
    case 'spot': {
      const item = new THREE.SpotLight(
        light.color,
        light.intensity,
        light.distance ?? 0,
        light.angle ?? Math.PI / 6,
        light.penumbra ?? 0.3,
      )
      item.position.fromArray(light.position)
      item.target.position.fromArray(light.target)
      return item
    }
    case 'rectArea':
    default: {
      // 离屏渲染不引入 RectAreaLightUniformsLib，按预检里的规则用点光近似。
      const item = new THREE.PointLight(light.color, light.intensity, light.distance ?? 0)
      item.position.fromArray(light.position)
      return item
    }
  }
}

function createCamera(profile: RenderProfile, aspect: number): THREE.Camera {
  const { camera } = profile
  return new THREE.PerspectiveCamera(camera.fov, aspect, camera.near, camera.far)
}

interface OffscreenScene {
  scene: THREE.Scene
  camera: THREE.Camera
  group: THREE.Group
  objects: Map<string, THREE.Object3D>
  explode: ExplodePoseRuntime
  dispose: () => void
}

async function createOffscreenScene(
  options: VideoExportOptions,
  width: number,
  height: number,
): Promise<OffscreenScene> {
  const built = await buildSceneGroup(options.scene, {
    // profile 已合并预设灯与场景灯；这里先不建灯光节点，避免重复。
    includeLights: false,
    includeCameras: false,
    materialEnvMapIntensity: options.materialEnvMapIntensity,
    resolveModel: options.resolveModel,
  })
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(
    options.profile.background.type === 'gradient'
      ? options.profile.background.from
      : options.profile.background.color,
  )
  scene.add(built.group)
  for (const light of options.profile.lights) {
    const object = createProfileLight(light)
    scene.add(object)
    if (object instanceof THREE.DirectionalLight || object instanceof THREE.SpotLight) {
      scene.add(object.target)
    }
  }
  const camera = createCamera(options.profile, width / height)
  camera.position.fromArray(options.profile.camera.position)
  camera.lookAt(new THREE.Vector3().fromArray(options.profile.camera.target))
  camera.updateMatrixWorld()
  return {
    scene,
    camera,
    group: built.group,
    objects: built.objects,
    explode: createExplodePoseRuntime(options.scene, built.objects),
    dispose: () => {
      built.dispose()
      for (const child of [...scene.children]) {
        if (child === built.group) continue
        scene.remove(child)
      }
      scene.background = null
    },
  }
}

/** 逐帧应用动画：写节点变换、材质颜色/透明度，并按 cameraCuts 切换相机。 */
function applyAnimation(
  runtime: OffscreenScene,
  options: VideoExportOptions,
  scene: Scene,
  time: number,
): void {
  const animation = options.animation
  if (!animation) return
  const samples = sampleSceneAnimation(animation, time, animation.loop)
  for (const [nodeId, sample] of samples) {
    const object = runtime.objects.get(nodeId)
    if (!object) continue
    if (sample.position) object.position.set(...sample.position)
    if (sample.rotation) object.quaternion.set(...sample.rotation)
    if (sample.scale) object.scale.set(...sample.scale)
    if (!sample.color && typeof sample.opacity !== 'number') continue
    object.traverse((child) => {
      const mesh = child as THREE.Mesh
      if (!mesh.isMesh || !mesh.material) return
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const material of list) {
        if (sample.color) applyColorToMaterial(material, sample.color)
        if (typeof sample.opacity === 'number') {
          material.opacity = sample.opacity
          material.transparent = sample.opacity < 1
          material.needsUpdate = true
        }
      }
    })
  }

  const cuts = animation.cameraCuts ?? []
  if (cuts.length === 0) return
  const cutId = cameraCutAt(animation, time)
  const node = cutId ? getNode(scene, cutId) : null
  if (!node || node.type !== 'camera') return
  runtime.camera.position.fromArray(node.transform.position)
  runtime.camera.lookAt(new THREE.Vector3().fromArray(node.camera.target))
  runtime.camera.updateMatrixWorld()
}

function pickAvcCodec(width: number, height: number): string {
  return width * height <= 1280 * 720 ? 'avc1.42001f' : 'avc1.4d002a'
}

async function supportsAvc(config: VideoEncoderConfig): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false
  try {
    const result = await VideoEncoder.isConfigSupported(config)
    return Boolean(result.supported)
  } catch {
    return false
  }
}

function pickRecorderMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null
  const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? null
}

/**
 * 主入口：按固定 fps 逐帧渲染并编码。
 * WebCodecs 失败（编码器不支持 / 运行时抛错）时自动回退 MediaRecorder(WebM)。
 */
export async function exportSceneVideo(options: VideoExportOptions): Promise<VideoExportResult> {
  const { duration, fps, width, height } = clampVideoOptions(options)
  const totalFrames = Math.max(1, Math.round(duration * fps))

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
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = options.scene.environment.exposure ?? 1

  const runtime = await createOffscreenScene(options, width, height)

  const renderFrame = (frame: number) => {
    const time = frame / fps
    const explodeMode = options.explodeMode ?? 'assembly'
    const explodeActive = explodeMode !== 'assembly' && runtime.explode.active
    // 先恢复基础位置，再叠加关键帧与拆解偏移，避免逐帧累计漂移。
    if (explodeActive) runtime.explode.reset()
    applyAnimation(runtime, options, options.scene, time)
    if (explodeActive) {
      if (explodeMode === 'exploded') runtime.explode.apply(1)
      else runtime.explode.apply((config) => explodeVideoProgress(config, time))
    }
    renderer.render(runtime.scene, runtime.camera)
    options.onProgress?.({ frame, total: totalFrames, ratio: (frame + 1) / totalFrames })
  }

  try {
    const codec = pickAvcCodec(width, height)
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate: options.bitrate,
      framerate: fps,
      // 兼容性优先：不要求硬件编码，Safari/软件路径更稳。
      latencyMode: 'quality',
    }

    if (await supportsAvc(config)) {
      try {
        return await encodeMp4({
          options,
          config,
          canvas,
          renderer,
          renderFrame,
          totalFrames,
          fps,
          width,
          height,
        })
      } catch (caught) {
        if (caught instanceof VideoExportCancelled) throw caught
        // 编码中途失败（驱动/内存）时退回 MediaRecorder，不阻断交付。
      }
    }

    return await recordWebm({
      options,
      canvas,
      renderFrame,
      totalFrames,
      fps,
    })
  } finally {
    runtime.dispose()
    renderer.dispose()
    canvas.width = 0
    canvas.height = 0
  }
}

interface EncodeMp4Input {
  options: VideoExportOptions
  config: VideoEncoderConfig
  canvas: HTMLCanvasElement
  renderer: THREE.WebGLRenderer
  renderFrame: (frame: number) => void
  totalFrames: number
  fps: number
  width: number
  height: number
}

async function encodeMp4(input: EncodeMp4Input): Promise<VideoExportResult> {
  const { options, config, canvas, renderFrame, totalFrames, fps } = input
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: config.width, height: config.height },
    fastStart: 'in-memory',
  })

  let encoderError: unknown = null
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (error) => {
      encoderError = error
    },
  })
  encoder.configure(config)

  const frameDuration = Math.round(1_000_000 / fps)
  try {
    for (let frame = 0; frame < totalFrames; frame += 1) {
      assertNotAborted(options.signal)
      if (encoderError) throw encoderError
      // 编码队列过长会显著增加内存；按计划 R-07 主动节流。
      while (encoder.encodeQueueSize > 4) {
        await new Promise((resolve) => setTimeout(resolve, 4))
        if (encoderError) throw encoderError
      }
      renderFrame(frame)
      const videoFrame = new VideoFrame(canvas, {
        timestamp: frame * frameDuration,
        duration: frameDuration,
      })
      encoder.encode(videoFrame, { keyFrame: frame % (fps * 2) === 0 })
      videoFrame.close()
      if (frame % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0))
    }
    assertNotAborted(options.signal)
    await encoder.flush()
    muxer.finalize()
  } finally {
    if (encoder.state !== 'closed') encoder.close()
  }

  return {
    blob: new Blob([target.buffer], { type: 'video/mp4' }),
    extension: 'mp4',
    fallback: false,
  }
}

interface RecordWebmInput {
  options: VideoExportOptions
  canvas: HTMLCanvasElement
  renderFrame: (frame: number) => void
  totalFrames: number
  fps: number
}

async function recordWebm(input: RecordWebmInput): Promise<VideoExportResult> {
  const { options, canvas, renderFrame, totalFrames, fps } = input
  const mimeType = pickRecorderMimeType()
  if (!mimeType) throw new Error('video_export_unsupported')

  const stream = canvas.captureStream(0)
  const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: options.bitrate,
  })
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
  })
  recorder.start()

  try {
    for (let frame = 0; frame < totalFrames; frame += 1) {
      assertNotAborted(options.signal)
      renderFrame(frame)
      // MediaRecorder 按真实时间录制：主动 requestFrame + 等待一帧间隔。
      track?.requestFrame()
      await new Promise((resolve) => setTimeout(resolve, Math.round(1000 / fps)))
    }
    assertNotAborted(options.signal)
  } finally {
    recorder.stop()
    for (const trackItem of stream.getTracks()) trackItem.stop()
  }
  await stopped

  return {
    blob: new Blob(chunks, { type: mimeType.split(';')[0] ?? 'video/webm' }),
    extension: 'webm',
    fallback: true,
  }
}
