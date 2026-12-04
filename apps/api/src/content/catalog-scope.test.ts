import { describe, expect, it } from 'vitest'

import { normalizeCatalogSearch, readCatalogWhitelist } from './catalog-scope'

describe('readCatalogWhitelist', () => {
  it('treats a missing field as unfiltered', () => {
    expect(readCatalogWhitelist({}, 'materialKeys')).toBeNull()
  })

  it('treats null as unfiltered', () => {
    expect(readCatalogWhitelist({ materialKeys: null }, 'materialKeys')).toBeNull()
  })

  it('treats an empty array as block-all', () => {
    expect(readCatalogWhitelist({ materialKeys: [] }, 'materialKeys')).toEqual([])
    expect(readCatalogWhitelist({ assetCategories: [] }, 'assetCategories')).toEqual([])
    expect(readCatalogWhitelist({ environmentKeys: [] }, 'environmentKeys')).toEqual([])
  })

  it('reads asset category keys and trims duplicates', () => {
    expect(
      readCatalogWhitelist(
        {
          assetCategories: [
            { key: ' furniture ', name: 'Furniture' },
            { key: 'lighting', name: 'Lighting' },
            { key: 'furniture', name: 'Duplicate' },
          ],
        },
        'assetCategories',
      ),
    ).toEqual(['furniture', 'lighting'])
  })

  it('reads material and environment key arrays', () => {
    expect(
      readCatalogWhitelist({ materialKeys: ['wood.oak', ' glass.clear '] }, 'materialKeys'),
    ).toEqual(['wood.oak', 'glass.clear'])
    expect(
      readCatalogWhitelist({ environmentKeys: ['studio.soft', 'studio.dark'] }, 'environmentKeys'),
    ).toEqual(['studio.soft', 'studio.dark'])
  })

  it('falls back to unfiltered for invalid or all-invalid data', () => {
    expect(readCatalogWhitelist({ materialKeys: 'wood.oak' }, 'materialKeys')).toBeNull()
    expect(readCatalogWhitelist({ materialKeys: [1, false] }, 'materialKeys')).toBeNull()
  })
})

describe('normalizeCatalogSearch', () => {
  it('normalizes full-width characters and case', () => {
    expect(normalizeCatalogSearch('  ＡＢＣ１２３  ')).toBe('abc123')
    expect(normalizeCatalogSearch('Sofa')).toBe('sofa')
  })
})
