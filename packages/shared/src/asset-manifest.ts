import { z } from 'zod'

import {
  assetGeometrySchema,
  catalogKeySchema,
  compositeNodeSchema,
  primitiveGeometrySchema,
  proceduralGeometrySchema,
  projectTypeCodeSchema,
  type AssetGeometry,
  type AssetPresetView,
  type CompositeNodeMaterial,
} from './content'

/**
 * C4 首期内容包 manifest 契约。
 *
 * 每件素材一个 JSON；几何仍走 `assetGeometrySchema`（导入时把 `materialKey`
 * 解析成完整材质快照后再 parse），名称/标签要求覆盖当前 14 种语言。
 */
export const ASSET_MANIFEST_LOCALES = [
  'zh-CN',
  'zh-TW',
  'en-US',
  'ja-JP',
  'ko-KR',
  'fr-FR',
  'de-DE',
  'es-ES',
  'pt-BR',
  'ru-RU',
  'ar-SA',
  'hi-IN',
  'id-ID',
  'vi-VN',
] as const

export type AssetManifestLocale = (typeof ASSET_MANIFEST_LOCALES)[number]

export const assetManifestRoomSchema = z.enum(['living', 'bedroom', 'kitchen', 'bath'])
export type AssetManifestRoom = z.infer<typeof assetManifestRoomSchema>

const manifestNameSchema = z.record(z.string(), z.string().trim().min(1).max(120))
const manifestTagsSchema = z.record(
  z.string(),
  z.array(z.string().trim().min(1).max(40)).min(1).max(8),
)

const localeKeys = new Set<string>(ASSET_MANIFEST_LOCALES)

/** 组合节点：不内嵌完整材质，只引用材质目录 key；导入时再解析成快照。 */
export const assetManifestNodeSchema = compositeNodeSchema.omit({ material: true }).extend({
  materialKey: catalogKeySchema.optional(),
})

export type AssetManifestNode = z.infer<typeof assetManifestNodeSchema>

export const assetManifestCompositeGeometrySchema = z
  .strictObject({
    kind: z.literal('composite'),
    nodes: z.array(assetManifestNodeSchema).min(1, '组合素材至少包含 1 个节点').max(200),
  })
  .superRefine((geometry, ctx) => {
    const ids = new Set<string>()

    geometry.nodes.forEach((node, index) => {
      if (ids.has(node.id)) {
        ctx.addIssue({ code: 'custom', message: '节点 ID 重复', path: ['nodes', index, 'id'] })
      }
      ids.add(node.id)
    })

    geometry.nodes.forEach((node, index) => {
      if (node.parentId !== null && !ids.has(node.parentId)) {
        ctx.addIssue({
          code: 'custom',
          message: '父节点不存在',
          path: ['nodes', index, 'parentId'],
        })
      }
      if (node.parentId === node.id) {
        ctx.addIssue({
          code: 'custom',
          message: '节点不能以自身为父节点',
          path: ['nodes', index, 'parentId'],
        })
      }
      if (node.type === 'mesh' && !node.geometry) {
        ctx.addIssue({
          code: 'custom',
          message: 'mesh 节点必须提供 geometry',
          path: ['nodes', index, 'geometry'],
        })
      }
      if (node.type === 'group' && node.geometry) {
        ctx.addIssue({
          code: 'custom',
          message: 'group 节点不能提供 geometry',
          path: ['nodes', index, 'geometry'],
        })
      }
      if (node.type === 'group' && node.materialKey) {
        ctx.addIssue({
          code: 'custom',
          message: 'group 节点不能引用材质',
          path: ['nodes', index, 'materialKey'],
        })
      }
      if (node.type === 'mesh' && !node.materialKey) {
        ctx.addIssue({
          code: 'custom',
          message: 'mesh 节点必须提供 materialKey',
          path: ['nodes', index, 'materialKey'],
        })
      }
    })

    const parentOf = new Map(geometry.nodes.map((node) => [node.id, node.parentId]))
    geometry.nodes.forEach((node, index) => {
      const visited = new Set<string>([node.id])
      let cursor = node.parentId
      while (cursor) {
        if (visited.has(cursor)) {
          ctx.addIssue({
            code: 'custom',
            message: '父子关系不能形成环',
            path: ['nodes', index, 'parentId'],
          })
          break
        }
        visited.add(cursor)
        cursor = parentOf.get(cursor) ?? null
      }
    })

    if (!geometry.nodes.some((node) => node.parentId === null)) {
      ctx.addIssue({ code: 'custom', message: '组合素材至少需要 1 个根节点', path: ['nodes'] })
    }
  })

export const assetManifestGeometrySchema = z.union([
  primitiveGeometrySchema,
  proceduralGeometrySchema,
  assetManifestCompositeGeometrySchema,
])

export type AssetManifestGeometry = z.infer<typeof assetManifestGeometrySchema>

export const assetManifestEntrySchema = z
  .strictObject({
    schemaVersion: z.literal(1).default(1),
    key: catalogKeySchema,
    projectType: projectTypeCodeSchema,
    /** 工业/工具类素材没有房间概念；室内清单继续写 room。 */
    room: assetManifestRoomSchema.optional(),
    category: z.string().trim().min(1).max(40),
    sortOrder: z.number().int().min(0).max(9999).default(0),
    source: z.enum(['system', 'manual']).default('manual'),
    isSystem: z.literal(true).default(true),
    reviewStatus: z.literal('approved').default('approved'),
    materialKey: catalogKeySchema,
    /** C1.4：可选族与变体参数，导入后原样落库。 */
    familyKey: z.string().trim().min(1).max(120).nullable().default(null),
    variantParams: z.record(z.string(), z.unknown()).default({}),
    name: manifestNameSchema,
    tags: manifestTagsSchema,
    geometry: assetManifestGeometrySchema,
  })
  .superRefine((entry, ctx) => {
    for (const locale of ASSET_MANIFEST_LOCALES) {
      if (!entry.name[locale]) {
        ctx.addIssue({
          code: 'custom',
          message: `缺少 ${locale} 名称`,
          path: ['name', locale],
        })
      }
      if (!entry.tags[locale]?.length) {
        ctx.addIssue({
          code: 'custom',
          message: `缺少 ${locale} 标签`,
          path: ['tags', locale],
        })
      }
    }

    for (const locale of Object.keys(entry.name)) {
      if (!localeKeys.has(locale)) {
        ctx.addIssue({
          code: 'custom',
          message: `未知语言 ${locale}`,
          path: ['name', locale],
        })
      }
    }
    for (const locale of Object.keys(entry.tags)) {
      if (!localeKeys.has(locale)) {
        ctx.addIssue({
          code: 'custom',
          message: `未知语言 ${locale}`,
          path: ['tags', locale],
        })
      }
    }

    if (!entry.key.startsWith(`${entry.projectType}.`)) {
      ctx.addIssue({
        code: 'custom',
        message: `素材 key 必须以 ${entry.projectType}. 开头`,
        path: ['key'],
      })
    }
  })

export type AssetManifestEntry = z.infer<typeof assetManifestEntrySchema>

/**
 * 把 manifest 的 `materialKey` 展开成完整材质快照，再交给 `assetGeometrySchema`
 * 校验一次。调用方负责在解析前确认材质 key 在目录中存在；这里对缺失 key
 * 使用仅含名称的最小快照，让不依赖数据库的静态校验也能跑通。
 */
export function materializeAssetManifestGeometry(
  geometry: AssetManifestGeometry,
  resolveMaterial?: (key: string) => CompositeNodeMaterial | null,
): AssetGeometry {
  if (geometry.kind === 'primitive' || geometry.kind === 'procedural') {
    return assetGeometrySchema.parse(geometry)
  }

  const nodes = geometry.nodes.map((node) => {
    if (node.type === 'group') {
      const { materialKey, ...rest } = node
      void materialKey
      return rest
    }

    const key = node.materialKey!
    const snapshot = resolveMaterial?.(key) ?? { name: key }
    const { materialKey, ...rest } = node
    void materialKey
    return { ...rest, material: snapshot }
  })

  return assetGeometrySchema.parse({ kind: 'composite', nodes })
}

export const assetManifestImportBodySchema = z.strictObject({
  manifests: z.array(z.unknown()).min(1, '至少上传 1 个 manifest').max(50, '单次最多导入 50 件'),
  dryRun: z.boolean().default(true),
})

export type AssetManifestImportBody = z.infer<typeof assetManifestImportBodySchema>

export type AssetManifestImportAction = 'create' | 'update' | 'unchanged' | 'error'

export interface AssetManifestItemError {
  path: string
  message: string
}

export interface AssetManifestItemResult {
  key: string
  action: AssetManifestImportAction
  id?: string
  errors?: AssetManifestItemError[]
}

export interface AssetManifestImportSummary {
  total: number
  create: number
  update: number
  unchanged: number
  error: number
}

export interface AssetManifestImportResult {
  dryRun: boolean
  applied: boolean
  summary: AssetManifestImportSummary
  results: AssetManifestItemResult[]
  /** 仅在 apply 成功时返回入库后的素材视图，供后台在浏览器内补生成缩略图。 */
  assets?: AssetPresetView[]
}
