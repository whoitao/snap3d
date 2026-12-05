import type { EditableGeometry } from '@snap3d/shared'

/**
 * D13.5 LOD 原型（实验）。
 *
 * 只有程序化曲面有「预览/全精度」两档；导入模型不做自动简化。
 * 采用带滞回的近/远阈值，避免相机在阈值附近抖动时反复重建几何。
 */
export type LodTier = 'preview' | 'full'

export interface LodOptions {
  /** 近处切全精度、远处切预览的距离。 */
  near?: number
  /** 滞后带：越过阈值后再移动这么多才切档。 */
  hysteresis?: number
}

export const DEFAULT_LOD_NEAR = 4
export const DEFAULT_LOD_HYSTERESIS = 0.6

export function isLodEligible(
  geometry: EditableGeometry | { kind: string } | null | undefined,
): boolean {
  return geometry?.kind === 'procedural'
}

/** 根据相机距离决定下一档；enabled=false 时保持当前档。 */
export function resolveLodTier(
  distance: number,
  current: LodTier,
  enabled: boolean,
  options: LodOptions = {},
): LodTier {
  if (!enabled || !Number.isFinite(distance)) return current

  const near = options.near ?? DEFAULT_LOD_NEAR
  const hysteresis = options.hysteresis ?? DEFAULT_LOD_HYSTERESIS
  const safeHysteresis = Math.max(0, hysteresis)

  if (current === 'preview' && distance <= near - safeHysteresis) return 'full'
  if (current === 'full' && distance >= near + safeHysteresis) return 'preview'
  return current
}

/** 初始档位：开启 LOD 时按当前距离取近/远，关闭时沿用默认预览档。 */
export function initialLodTier(
  distance: number,
  enabled: boolean,
  fallback: LodTier,
  options: LodOptions = {},
): LodTier {
  if (!enabled) return fallback
  const near = options.near ?? DEFAULT_LOD_NEAR
  return distance <= near ? 'full' : 'preview'
}
