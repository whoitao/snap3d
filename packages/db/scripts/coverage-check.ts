/**
 * B4 C4.1：只读盘点缩略图覆盖率，并抽查文件可访问/大小（不写库、不打印存储地址）。
 *
 * 用法：
 *   pnpm --filter @snap3d/db audit:thumbnails
 */
import { count, sql } from 'drizzle-orm'
import { resolveStorageUrl } from '@snap3d/shared'

import { createDatabase } from '../src/client'
import { readDatabaseUrl } from '../src/env'
import {
  assetPresets,
  environments,
  lights,
  materials,
  projectTypes,
  sceneTemplates,
} from '../src/schema'

async function main() {
  const { db, pool } = createDatabase(readDatabaseUrl())
  try {
    const covered = sql<number>`count(*) filter (where thumbnail_url is not null and btrim(thumbnail_url) <> '')::int`

    const groups = [
      ['asset', await db.select({ total: count(), withThumb: covered }).from(assetPresets)],
      ['material', await db.select({ total: count(), withThumb: covered }).from(materials)],
      ['environment', await db.select({ total: count(), withThumb: covered }).from(environments)],
      ['light', await db.select({ total: count(), withThumb: covered }).from(lights)],
      ['template', await db.select({ total: count(), withThumb: covered }).from(sceneTemplates)],
      [
        'project_type',
        await db
          .select({
            total: count(),
            withThumb: sql<number>`count(*) filter (where cover_url is not null and btrim(cover_url) <> '')::int`,
          })
          .from(projectTypes),
      ],
    ] as const

    for (const [name, rows] of groups) {
      const row = rows[0]
      console.log(
        `${name}\ttotal=${row?.total}\twithThumb=${row?.withThumb}\tmissing=${Number(row?.total ?? 0) - Number(row?.withThumb ?? 0)}`,
      )
    }

    const missingAssets = await db
      .select({ key: assetPresets.key, active: assetPresets.isActive })
      .from(assetPresets)
      .where(sql`${assetPresets.thumbnailUrl} is null or btrim(${assetPresets.thumbnailUrl}) = ''`)
    console.log('missing assets:', missingAssets)

    // 文件抽查：HEAD 公开地址，输出状态/类型/字节数，不输出 URL。
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
    const bucket = process.env.NEXT_PUBLIC_STORAGE_BUCKET ?? 'snap3d'
    const probe = async (label: string, path: string | null) => {
      const url = resolveStorageUrl(path, base, bucket)
      if (!url) return `${label}\tno-url`
      try {
        const res = await fetch(url, { method: 'HEAD' })
        return `${label}\tstatus=${res.status}\ttype=${res.headers.get('content-type')}\tbytes=${res.headers.get('content-length')}`
      } catch (error) {
        return `${label}\terror=${(error as Error).message}`
      }
    }

    const templateRows = await db
      .select({ key: sceneTemplates.key, url: sceneTemplates.thumbnailUrl })
      .from(sceneTemplates)
    for (const row of templateRows) console.log(await probe(`template:${row.key}`, row.url))

    const materialRows = await db
      .select({ key: materials.key, url: materials.thumbnailUrl })
      .from(materials)
    for (const row of materialRows) console.log(await probe(`material:${row.key}`, row.url))
  } finally {
    await pool.end()
  }
}

await main()
