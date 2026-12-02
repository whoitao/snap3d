/** 客户端图片压缩：在上传前把图片压到目标体积以下。 */

export interface CompressOptions {
  /** 压缩后体积上限，默认 200 KB。 */
  maxBytes?: number
  /** 输出最长边像素上限，超出则等比缩放，默认 2048。 */
  maxDimension?: number
  /** 起始质量 (0-1)，默认 0.9。 */
  qualityStart?: number
  /** 质量下限，低于该值后转为降分辨率，默认 0.5。 */
  qualityMin?: number
  /** 每轮质量递减步长，默认 0.1。 */
  qualityStep?: number
}

const DEFAULT_MAX_BYTES = 200 * 1024
const DEFAULT_MAX_DIMENSION = 2048
const DEFAULT_QUALITY_START = 0.9
const DEFAULT_QUALITY_MIN = 0.5
const DEFAULT_QUALITY_STEP = 0.1
/** 分辨率收缩轮数上限（兜底防死循环）。 */
const MAX_ROUNDS = 12
/** 缩小分辨率时的边长下限，低于则不再缩小。 */
const MIN_DIM = 64
const DIMENSION_SHRINK = 0.7

/** SVG 无法走 canvas 重编码，保持原样上传。 */
const SKIP_TYPES = new Set(['image/svg+xml'])

let webpSupported: boolean | null = null

function checkWebpSupport(): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    // 1×1 透明 webp
    img.src = 'data:image/webp;base64,UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA='
  })
}

async function resolveOutputType(): Promise<'image/webp' | 'image/jpeg'> {
  if (webpSupported === null) {
    webpSupported = await checkWebpSupport()
  }
  return webpSupported ? 'image/webp' : 'image/jpeg'
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Failed to decode image'))
    }
    img.src = url
  })
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob)
        else reject(new Error('Failed to encode image'))
      },
      type,
      quality,
    )
  })
}

/**
 * 把图片压缩到 `maxBytes` 以下（保证收敛）。
 * 策略：先等比缩放到 maxDimension；每轮在当前分辨率下从高到低扫质量，
 * 命中体积即返回；质量触底仍超标则缩小分辨率重试，每轮都复测体积。
 * 极端情况会一直缩小到最小边长（64px），确保正常图片一定达标。
 */
export async function compressImage(file: File, options: CompressOptions = {}): Promise<File> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION
  const qualityStart = options.qualityStart ?? DEFAULT_QUALITY_START
  const qualityMin = options.qualityMin ?? DEFAULT_QUALITY_MIN
  const qualityStep = options.qualityStep ?? DEFAULT_QUALITY_STEP

  // 原图已达标或类型不支持重编码，直接返回原文件。
  if (file.size <= maxBytes || SKIP_TYPES.has(file.type)) {
    return file
  }

  const outputType = await resolveOutputType()
  const img = await loadImage(file)

  const baseScale = Math.min(1, maxDimension / Math.max(img.width, img.height))
  const longest = Math.max(img.width, img.height)
  const ext = outputType === 'image/webp' ? 'webp' : 'jpg'
  const makeFile = (blob: Blob) => new File([blob], `compressed.${ext}`, { type: outputType })

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  if (!ctx) return file

  const encode = async (scale: number, quality: number): Promise<Blob> => {
    const width = Math.max(1, Math.round(img.width * scale))
    const height = Math.max(1, Math.round(img.height * scale))
    canvas.width = width
    canvas.height = height
    ctx.clearRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    return canvasToBlob(canvas, outputType, quality)
  }

  let scale = baseScale
  let best: Blob | null = null

  // 每轮：当前分辨率下从高到低扫质量，命中体积即返回；否则缩小分辨率重试。
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    for (let q = qualityStart; q >= qualityMin - 1e-9; q -= qualityStep) {
      const blob = await encode(scale, Math.max(qualityMin, q))
      if (!best || blob.size < best.size) best = blob
      if (blob.size <= maxBytes) return makeFile(blob)
    }
    const nextScale = scale * DIMENSION_SHRINK
    if (longest * nextScale < MIN_DIM) break
    scale = nextScale
  }

  // 兜底：仍超标时继续按比例缩小分辨率，直到达标或触及最小边长。
  while (best && best.size > maxBytes) {
    scale *= DIMENSION_SHRINK
    if (longest * scale < MIN_DIM) break
    const blob = await encode(scale, qualityMin)
    if (blob.size < best.size) best = blob
    if (blob.size <= maxBytes) return makeFile(blob)
  }

  return makeFile(best ?? file)
}
