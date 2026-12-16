import { TEXTURE_CHANNELS, type MaterialParams } from '@snap3d/shared'

/**
 * M4-1：纹理尺寸/格式/内存预算（纯函数）
 * ====================================
 *
 * 场景 JSON 只存贴图路径，不存尺寸；这里用两种来源估算显存：
 * - 调用方提供 `sizes`（运行时解码后的实际尺寸）；
 * - 未提供时按 1024×1024 RGBA8 估算，并标记 `estimated`。
 *
 * 口径：RGBA8 + 完整 mip 链 ≈ width × height × 4 × 4/3；
 * KTX2 按 1/4（BC7 级压缩）估算。这里只做预算提示，不做压缩（KTX2 归 M4-6）。
 */

export const TEXTURE_MEMORY_BUDGET_BYTES = 256 * 1024 * 1024
export const TEXTURE_RECOMMENDED_MAX_DIMENSION = 2048
export const TEXTURE_HARD_MAX_DIMENSION = 4096
export const DEFAULT_TEXTURE_ESTIMATE_SIZE = 1024

export interface TextureSizeHint {
  width: number
  height: number
  format?: 'png' | 'jpeg' | 'webp' | 'ktx2'
}

export interface TextureBudgetWarning {
  code: 'texture_over_budget' | 'texture_dimension_exceeded' | 'texture_size_estimated'
  message: string
  path?: string
}

export interface TextureBudgetEntry {
  path: string
  /** 引用该贴图的材质通道（map、normalMap…）。 */
  channels: string[]
  width: number
  height: number
  estimated: boolean
  bytes: number
}

export interface TextureBudgetResult {
  entries: TextureBudgetEntry[]
  totalBytes: number
  budgetBytes: number
  overBudget: boolean
  maxDimension: number
  warnings: TextureBudgetWarning[]
}

export interface TextureBudgetOptions {
  sizes?: Readonly<Record<string, TextureSizeHint>>
  budgetBytes?: number
  recommendedMaxDimension?: number
  hardMaxDimension?: number
}

type MaterialLike = Partial<Pick<MaterialParams, (typeof TEXTURE_CHANNELS)[number]>> & {
  name?: string
}

function guessFormat(path: string): TextureSizeHint['format'] {
  const match = /\.([a-z0-9]+)(?:[?#]|$)/i.exec(path)
  const extension = match?.[1]?.toLowerCase()
  if (extension === 'ktx2') return 'ktx2'
  if (extension === 'jpg' || extension === 'jpeg') return 'jpeg'
  if (extension === 'webp') return 'webp'
  return 'png'
}

function bytesPerTexture(
  width: number,
  height: number,
  format: TextureSizeHint['format'] | undefined,
): number {
  const pixels = Math.max(1, Math.round(width)) * Math.max(1, Math.round(height))
  if (format === 'ktx2') return Math.round(pixels)
  return Math.round(pixels * 4 * (4 / 3))
}

/** 扫描材质表，按贴图路径聚合通道与显存估算。 */
export function computeTextureBudget(
  materials: Readonly<Record<string, MaterialLike>>,
  options: TextureBudgetOptions = {},
): TextureBudgetResult {
  const budgetBytes = options.budgetBytes ?? TEXTURE_MEMORY_BUDGET_BYTES
  const recommendedMax = options.recommendedMaxDimension ?? TEXTURE_RECOMMENDED_MAX_DIMENSION
  const hardMax = options.hardMaxDimension ?? TEXTURE_HARD_MAX_DIMENSION
  const sizes = options.sizes ?? {}

  const entries = new Map<string, TextureBudgetEntry>()
  for (const material of Object.values(materials)) {
    if (!material) continue
    for (const channel of TEXTURE_CHANNELS) {
      const path = material[channel]
      if (typeof path !== 'string' || !path) continue

      const existing = entries.get(path)
      const hint = sizes[path]
      const format = hint?.format ?? guessFormat(path)
      const width = hint?.width ?? DEFAULT_TEXTURE_ESTIMATE_SIZE
      const height = hint?.height ?? DEFAULT_TEXTURE_ESTIMATE_SIZE
      const estimated = hint === undefined

      if (existing) {
        if (!existing.channels.includes(channel)) existing.channels.push(channel)
        continue
      }

      entries.set(path, {
        path,
        channels: [channel],
        width,
        height,
        estimated,
        bytes: bytesPerTexture(width, height, format),
      })
    }
  }

  const list = [...entries.values()].sort(
    (a, b) => b.bytes - a.bytes || a.path.localeCompare(b.path),
  )
  const totalBytes = list.reduce((sum, entry) => sum + entry.bytes, 0)
  const maxDimension = list.reduce((max, entry) => Math.max(max, entry.width, entry.height), 0)

  const warnings: TextureBudgetWarning[] = []
  if (list.some((entry) => entry.estimated)) {
    warnings.push({
      code: 'texture_size_estimated',
      message: `部分贴图尺寸未知，按 ${DEFAULT_TEXTURE_ESTIMATE_SIZE}×${DEFAULT_TEXTURE_ESTIMATE_SIZE} RGBA8 估算`,
    })
  }
  if (totalBytes > budgetBytes) {
    warnings.push({
      code: 'texture_over_budget',
      message: `贴图显存估算 ${(totalBytes / (1024 * 1024)).toFixed(1)} MB，超过预算 ${(budgetBytes / (1024 * 1024)).toFixed(0)} MB`,
    })
  }
  const oversized = list.filter((entry) => Math.max(entry.width, entry.height) > recommendedMax)
  if (oversized.length > 0) {
    warnings.push({
      code: 'texture_dimension_exceeded',
      message:
        Math.max(...oversized.map((entry) => Math.max(entry.width, entry.height))) > hardMax
          ? `贴图尺寸超过硬件安全上限 ${hardMax}px：${oversized[0]!.path}`
          : `建议将 ${oversized.length} 张贴图降到 ${recommendedMax}px 以内：${oversized[0]!.path}`,
    })
  }

  return {
    entries: list,
    totalBytes,
    budgetBytes,
    overBudget: totalBytes > budgetBytes,
    maxDimension,
    warnings,
  }
}

/** 单个材质的贴图显存（按同一估算口径），用于 Inspector 提示。 */
export function estimateMaterialTextureBytes(material: MaterialLike): number {
  return computeTextureBudget({ material }).totalBytes
}
