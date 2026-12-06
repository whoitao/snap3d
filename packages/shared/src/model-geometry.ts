import { z } from 'zod'

/**
 * C1.2：模型几何引用下沉到 shared，避免 `@snap3d/shared` ↔ `@snap3d/scene`
 * 的循环依赖。Scene v3 继续导出同名 schema，历史场景字节保持不变。
 *
 * 一个 model 节点只引用不可变模型文件中的一个 mesh；多网格 GLB 在素材层
 * 包装成 composite（每个 mesh 一个节点）。
 */
export const modelGeometrySchema = z.strictObject({
  kind: z.literal('model'),
  modelId: z.string().uuid(),
  meshKey: z.string().trim().min(1).max(120),
})

export type ModelGeometry = z.infer<typeof modelGeometrySchema>

export function isModelGeometry(value: unknown): value is ModelGeometry {
  if (!value || typeof value !== 'object') return false
  const geometry = value as { kind?: unknown; modelId?: unknown; meshKey?: unknown }
  return (
    geometry.kind === 'model' &&
    typeof geometry.modelId === 'string' &&
    typeof geometry.meshKey === 'string'
  )
}
