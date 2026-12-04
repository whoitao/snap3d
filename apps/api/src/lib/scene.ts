import type { Database } from '@snap3d/db'
import { and, inArray, isNotNull } from 'drizzle-orm'

import { materials } from '@snap3d/db'

/**
 * 把场景材质中 `sourceMaterialId` 匹配到的 catalog 材质的贴图字段（map/normalMap/roughnessMap）
 * 回填到场景材质中**为空**的字段里。只填空字段，不覆盖已存在值。
 * 返回新的 scene 对象（不 mutate 输入）。
 */
export async function fillSceneMaterialTextures(
  db: Database,
  scene: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const materialsMap = (scene as { materials?: Record<string, Record<string, unknown>> }).materials
  if (!materialsMap) return scene

  // 1. 收集所有非空的 sourceMaterialId
  const sourceIds = Array.from(
    new Set(
      Object.values(materialsMap)
        .map((m) => m.sourceMaterialId as string | undefined)
        .filter((v): v is string => typeof v === 'string' && v.length > 0),
    ),
  )
  if (sourceIds.length === 0) return scene

  // 2. 批量查 catalog materials 的 id + params
  const rows = await db
    .select({ id: materials.id, params: materials.params })
    .from(materials)
    .where(and(inArray(materials.id, sourceIds), isNotNull(materials.params)))

  if (rows.length === 0) return scene

  const byId = new Map<string, Record<string, unknown>>()
  for (const row of rows) {
    if (row.params && typeof row.params === 'object')
      byId.set(row.id, row.params as Record<string, unknown>)
  }
  if (byId.size === 0) return scene

  // 3. 回填（只填空值）
  const filledMaterials: Record<string, Record<string, unknown>> = {}
  for (const [matId, mat] of Object.entries(materialsMap)) {
    const srcId = mat.sourceMaterialId as string | undefined
    const srcParams = srcId ? byId.get(srcId) : undefined
    if (!srcParams) {
      filledMaterials[matId] = mat
      continue
    }
    filledMaterials[matId] = {
      ...mat,
      map: mat.map ?? srcParams.map ?? null,
      normalMap: mat.normalMap ?? srcParams.normalMap ?? null,
      roughnessMap: mat.roughnessMap ?? srcParams.roughnessMap ?? null,
      aoMap: mat.aoMap ?? srcParams.aoMap ?? null,
      metalnessMap: mat.metalnessMap ?? srcParams.metalnessMap ?? null,
      emissiveMap: mat.emissiveMap ?? srcParams.emissiveMap ?? null,
      alphaMap: mat.alphaMap ?? srcParams.alphaMap ?? null,
    }
  }

  return { ...scene, materials: filledMaterials }
}
