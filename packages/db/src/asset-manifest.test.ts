import { readFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import {
  ASSET_MANIFEST_LOCALES,
  DEFAULT_MATERIAL_PARAMS,
  assetManifestEntrySchema,
  computeAssetMetrics,
  materializeAssetManifestGeometry,
} from '@snap3d/shared'
import { describe, expect, it } from 'vitest'

const MANIFEST_DIR = fileURLToPath(new URL('../../../content/v2-manifest/', import.meta.url))
const INTERIOR_CATEGORIES = new Set(['wall', 'floor', 'furniture', 'decor'])

describe('C4 首期内容包 manifest', () => {
  it('20 件清单覆盖客厅 8 / 卧室 6 / 厨卫 6，且全部通过 schema 与预算检查', async () => {
    const files = (await readdir(MANIFEST_DIR)).filter((file) => file.endsWith('.json')).sort()
    expect(files).toHaveLength(20)

    const keys = new Set<string>()
    const rooms = { living: 0, bedroom: 0, kitchen: 0, bath: 0 }

    for (const file of files) {
      const raw = JSON.parse(await readFile(`${MANIFEST_DIR}${file}`, 'utf8'))
      const parsed = assetManifestEntrySchema.safeParse(raw)
      if (!parsed.success) {
        throw new Error(`${file}: ${parsed.error.issues[0]?.message ?? 'schema 校验失败'}`)
      }
      const entry = parsed.data

      expect(`${entry.key}.json`).toBe(file)
      expect(keys.has(entry.key)).toBe(false)
      keys.add(entry.key)

      expect(entry.projectType).toBe('interior')
      expect(INTERIOR_CATEGORIES.has(entry.category)).toBe(true)
      expect(entry.source).toBe('manual')
      expect(entry.isSystem).toBe(true)
      expect(entry.reviewStatus).toBe('approved')
      for (const locale of ASSET_MANIFEST_LOCALES) {
        expect(entry.name[locale]?.length).toBeGreaterThan(0)
        expect(entry.tags[locale]?.length).toBeGreaterThan(0)
      }

      const geometry = materializeAssetManifestGeometry(entry.geometry, (key) => ({
        name: key,
        ...DEFAULT_MATERIAL_PARAMS,
      }))
      const meta = computeAssetMetrics(geometry, DEFAULT_MATERIAL_PARAMS)
      expect(meta.metrics.nodes).toBeLessThanOrEqual(200)
      expect(meta.metrics.triangles).toBeLessThanOrEqual(20_000)

      if (entry.room) rooms[entry.room] += 1
    }

    expect(rooms).toEqual({ living: 8, bedroom: 6, kitchen: 4, bath: 2 })
    expect(keys.size).toBe(20)
  })
})
