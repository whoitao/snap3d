/**
 * C2 老素材元数据回填（手动执行，默认 dry-run）。
 *
 * 用法（在仓库根执行）：
 *   pnpm --filter @snap3d/db backfill:assets            # 只打印 diff，不写库
 *   pnpm --filter @snap3d/db backfill:assets -- --apply # 确认后写库
 *
 * 说明：
 * - 脚本只补齐 bbox / anchors / metrics；triangle_count 仅在为空时用 metrics.triangles 补上。
 * - 重复执行幂等：值完全相同不会产生 UPDATE。
 * - 缩略图不在此脚本生成：WebGL 只能在浏览器里跑，缩略图由编辑器「存为素材」时生成后随请求上传。
 * - 执行前请先备份数据库，并确认 DATABASE_URL 指向目标环境；脚本不会自动备份。
 */
import {
  computeAssetMetrics,
  parseAssetGeometry,
  parseMaterialParams,
  type AssetAnchors,
  type AssetBbox,
  type AssetMetrics,
} from '@snap3d/shared'
import { asc, eq, inArray } from 'drizzle-orm'

import { closeDatabase, getDatabase } from '../src/client'
import { loadEnv } from '../src/env'
import { assetPresets, materials } from '../src/schema'

const APPLY = process.argv.includes('--apply')

interface AssetChange {
  id: string
  key: string
  before: {
    bbox: unknown
    anchors: unknown
    metrics: unknown
    triangleCount: number | null
  }
  after: {
    bbox: AssetBbox
    anchors: AssetAnchors
    metrics: AssetMetrics
    triangleCount: number
  }
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
}

async function main() {
  loadEnv()
  const db = getDatabase()

  console.log(`[backfill-assets] mode=${APPLY ? 'apply' : 'dry-run'}`)

  const rows = await db
    .select({
      id: assetPresets.id,
      key: assetPresets.key,
      geometry: assetPresets.geometry,
      materialId: assetPresets.materialId,
      triangleCount: assetPresets.triangleCount,
      bbox: assetPresets.bbox,
      anchors: assetPresets.anchors,
      metrics: assetPresets.metrics,
    })
    .from(assetPresets)
    .orderBy(asc(assetPresets.key))

  const materialIds = [...new Set(rows.map((row) => row.materialId).filter(Boolean))] as string[]
  const materialRows =
    materialIds.length > 0
      ? await db
          .select({ id: materials.id, params: materials.params })
          .from(materials)
          .where(inArray(materials.id, materialIds))
      : []
  const materialParams = new Map(
    materialRows.map((row) => [row.id, parseMaterialParams(row.params)]),
  )

  const changes: AssetChange[] = []

  for (const row of rows) {
    const meta = computeAssetMetrics(
      parseAssetGeometry(row.geometry),
      row.materialId ? (materialParams.get(row.materialId) ?? null) : null,
    )
    const nextTriangleCount = row.triangleCount ?? meta.metrics.triangles

    if (
      sameJson(row.bbox, meta.bbox) &&
      sameJson(row.anchors, meta.anchors) &&
      sameJson(row.metrics, meta.metrics) &&
      row.triangleCount === nextTriangleCount
    ) {
      continue
    }

    changes.push({
      id: row.id,
      key: row.key,
      before: {
        bbox: row.bbox,
        anchors: row.anchors,
        metrics: row.metrics,
        triangleCount: row.triangleCount,
      },
      after: {
        bbox: meta.bbox,
        anchors: meta.anchors,
        metrics: meta.metrics,
        triangleCount: nextTriangleCount,
      },
    })
  }

  console.log(
    `[backfill-assets] scanned=${rows.length} changed=${changes.length} skipped=${rows.length - changes.length}`,
  )

  for (const change of changes) {
    console.log(
      JSON.stringify({
        id: change.id,
        key: change.key,
        before: change.before,
        after: change.after,
      }),
    )
  }

  if (!APPLY) {
    console.log('[backfill-assets] dry-run finished; re-run with --apply to write changes')
    return
  }

  for (const change of changes) {
    await db
      .update(assetPresets)
      .set({
        bbox: change.after.bbox,
        anchors: change.after.anchors,
        metrics: change.after.metrics,
        triangleCount: change.after.triangleCount,
        updatedAt: new Date(),
      })
      .where(eq(assetPresets.id, change.id))
  }

  console.log(`[backfill-assets] applied=${changes.length}`)
}

main()
  .catch((error) => {
    console.error('[backfill-assets] failed', error)
    process.exitCode = 1
  })
  .finally(async () => {
    await closeDatabase()
  })
