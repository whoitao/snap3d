/**
 * 编辑器吸附的纯函数。TransformControls 的步长由场景 editor.snap 提供，
 * 这里只负责数值取整，便于单测与后续属性面板/对齐工具复用。
 */

export const DEFAULT_SNAP_TRANSLATE = 0.01
export const DEFAULT_SNAP_ROTATE_DEGREES = 15
export const DEFAULT_SNAP_SCALE = 0.1

export function sanitizeSnapStep(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

/** 把数值吸附到最近的 step 倍数；step 非法时原样返回。 */
export function snapToStep(value: number, step: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return value
  return Math.round(value / step) * step
}

export function snapVector(
  value: readonly [number, number, number],
  step: number,
): [number, number, number] {
  return [snapToStep(value[0], step), snapToStep(value[1], step), snapToStep(value[2], step)]
}

export function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180
}

/** 角度吸附（度），对 360 取模，避免 -0 与超出一圈。 */
export function snapDegrees(value: number, stepDegrees: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(stepDegrees) || stepDegrees <= 0) return value
  const snapped = Math.round(value / stepDegrees) * stepDegrees
  const normalized = ((snapped % 360) + 360) % 360
  return normalized === 0 ? 0 : normalized
}

/** 旋转吸附步长（弧度），供 TransformControls.rotationSnap 使用。 */
export function rotationSnapRadians(stepDegrees: number): number {
  return degreesToRadians(sanitizeSnapStep(stepDegrees, DEFAULT_SNAP_ROTATE_DEGREES))
}
