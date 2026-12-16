import { describe, expect, it } from 'vitest'

import { B3_LOCALES } from './b3-shared'
import {
  EDUCATION_ASSET_SEEDS,
  EDUCATION_MATERIAL_SEEDS,
  EDUCATION_PROJECT_TYPE,
  EDUCATION_PROJECT_TYPE_DESCRIPTION,
  EDUCATION_PROJECT_TYPE_NAME,
  EDUCATION_TEMPLATE_SEEDS,
  assertEducationLocalized,
} from './education-content'
import { validateEducationContent } from '../scripts/seed-education'

describe('教育教学内容清单', () => {
  it('项目类型单位/网格/导出缩放符合约定', () => {
    expect(EDUCATION_PROJECT_TYPE.code).toBe('education')
    expect(EDUCATION_PROJECT_TYPE.unit).toBe('cm')
    expect(EDUCATION_PROJECT_TYPE.displayUnit).toBe('cm')
    expect(EDUCATION_PROJECT_TYPE.gridSize).toBe(0.1)
    expect(EDUCATION_PROJECT_TYPE.config.exportDefaults.unitScale).toBe(0.01)
    expect(EDUCATION_PROJECT_TYPE.config.sceneLimits).toEqual({
      maxNodes: 400,
      maxTriangles: 200000,
      maxShadowLights: 6,
    })
    expect(EDUCATION_PROJECT_TYPE.coverUrl).toBe('/content/education/cover-education.png')
  })

  it('项目类型 / 模板 / 素材 / 材质都有 14 语言名称', () => {
    expect(() =>
      assertEducationLocalized('project type', EDUCATION_PROJECT_TYPE_NAME),
    ).not.toThrow()
    expect(() =>
      assertEducationLocalized('project type description', EDUCATION_PROJECT_TYPE_DESCRIPTION),
    ).not.toThrow()

    for (const template of EDUCATION_TEMPLATE_SEEDS) {
      for (const locale of B3_LOCALES) {
        expect(template.name[locale]?.length, `${template.key} ${locale}`).toBeGreaterThan(0)
        expect(template.description[locale]?.length, `${template.key} ${locale}`).toBeGreaterThan(0)
      }
    }
    for (const asset of EDUCATION_ASSET_SEEDS) {
      for (const locale of B3_LOCALES) {
        expect(asset.name[locale]?.length, `${asset.key} ${locale}`).toBeGreaterThan(0)
      }
    }
    for (const material of EDUCATION_MATERIAL_SEEDS) {
      for (const locale of B3_LOCALES) {
        expect(material.name[locale]?.length, `${material.key} ${locale}`).toBeGreaterThan(0)
      }
    }
  })

  it('五个模板且只有一个默认模板（地球自转）', () => {
    expect(EDUCATION_TEMPLATE_SEEDS).toHaveLength(5)
    const defaults = EDUCATION_TEMPLATE_SEEDS.filter((seed) => seed.isDefault)
    expect(defaults).toHaveLength(1)
    expect(defaults[0]?.key).toBe('education.earth')
    expect(new Set(EDUCATION_TEMPLATE_SEEDS.map((seed) => seed.key)).size).toBe(5)
    for (const seed of EDUCATION_TEMPLATE_SEEDS) {
      expect(seed.thumbnailUrl).toMatch(/^\/content\/education\//)
    }
  })

  it('素材分类与材质 key 都在项目类型配置白名单内', () => {
    const categories = new Set<string>(
      EDUCATION_PROJECT_TYPE.config.assetCategories.map((item) => item.key),
    )
    const materialKeys = new Set<string>(EDUCATION_PROJECT_TYPE.config.materialKeys)
    const seededMaterials = new Set<string>(EDUCATION_MATERIAL_SEEDS.map((seed) => seed.key))

    for (const asset of EDUCATION_ASSET_SEEDS) {
      expect(categories.has(asset.category), asset.key).toBe(true)
      expect(materialKeys.has(asset.materialKey), asset.key).toBe(true)
      expect(seededMaterials.has(asset.materialKey), asset.key).toBe(true)
    }
    for (const key of seededMaterials) expect(materialKeys.has(key), key).toBe(true)
    expect(new Set(EDUCATION_ASSET_SEEDS.map((seed) => seed.key)).size).toBe(
      EDUCATION_ASSET_SEEDS.length,
    )
  })

  it('五个模板通过静态校验（v3 + 预算）', () => {
    expect(() => validateEducationContent()).not.toThrow()
  })
})
