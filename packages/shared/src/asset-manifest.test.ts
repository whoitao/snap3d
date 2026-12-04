import { describe, expect, it } from 'vitest'

import {
  ASSET_MANIFEST_LOCALES,
  assetManifestEntrySchema,
  materializeAssetManifestGeometry,
} from './asset-manifest'
import { DEFAULT_MATERIAL_PARAMS } from './content'

function localized<T>(make: (locale: string) => T): Record<string, T> {
  return Object.fromEntries(ASSET_MANIFEST_LOCALES.map((locale) => [locale, make(locale)]))
}

function manifest(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    key: 'interior.living.test-table',
    projectType: 'interior',
    room: 'living',
    category: 'furniture',
    sortOrder: 1,
    source: 'manual',
    isSystem: true,
    reviewStatus: 'approved',
    materialKey: 'wood.oak',
    name: localized((locale) => `Table ${locale}`),
    tags: localized(() => ['living', 'furniture']),
    geometry: {
      kind: 'composite',
      nodes: [
        {
          id: 'root',
          name: 'Root',
          parentId: null,
          type: 'group',
        },
        {
          id: 'top',
          name: 'Top',
          parentId: 'root',
          type: 'mesh',
          geometry: {
            kind: 'primitive',
            shape: 'box',
            params: { width: 1, height: 0.05, depth: 0.6 },
          },
          materialKey: 'wood.oak',
        },
      ],
    },
    ...overrides,
  }
}

describe('C4 asset manifest schema', () => {
  it('接受覆盖 14 语言的组合素材', () => {
    const parsed = assetManifestEntrySchema.safeParse(manifest())
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.geometry.kind).toBe('composite')
      expect(Object.keys(parsed.data.name)).toHaveLength(ASSET_MANIFEST_LOCALES.length)
    }
  })

  it('缺少任意一种语言名称或标签即失败', () => {
    const name = localized((locale) => `Table ${locale}`)
    delete name['vi-VN']
    expect(assetManifestEntrySchema.safeParse(manifest({ name })).success).toBe(false)

    const tags = localized(() => ['living'])
    delete tags['ar-SA']
    expect(assetManifestEntrySchema.safeParse(manifest({ tags })).success).toBe(false)
  })

  it('拒绝未知语言、错误 key 前缀和缺少材质的网格', () => {
    const name = { ...localized((locale) => `Table ${locale}`), 'xx-XX': 'Unknown' }
    expect(assetManifestEntrySchema.safeParse(manifest({ name })).success).toBe(false)
    expect(assetManifestEntrySchema.safeParse(manifest({ key: 'appliance.table' })).success).toBe(
      false,
    )

    const geometry = manifest().geometry
    const nodes = geometry.nodes.map((node) =>
      node.id === 'top' ? { ...node, materialKey: undefined } : node,
    )
    expect(
      assetManifestEntrySchema.safeParse(manifest({ geometry: { ...geometry, nodes } })).success,
    ).toBe(false)
  })

  it('展开 materialKey 后可通过 assetGeometrySchema', () => {
    const parsed = assetManifestEntrySchema.parse(manifest())
    const geometry = materializeAssetManifestGeometry(parsed.geometry, (key) => ({
      name: key,
      ...DEFAULT_MATERIAL_PARAMS,
    }))
    expect(geometry.kind).toBe('composite')
    if (geometry.kind === 'composite') {
      expect(geometry.nodes.find((node) => node.id === 'top')?.material?.name).toBe('wood.oak')
      expect(geometry.nodes.find((node) => node.id === 'root')).not.toHaveProperty('material')
    }
  })
})
