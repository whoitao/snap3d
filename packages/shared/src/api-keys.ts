import { z } from 'zod'

/** API Key 作用域：每个 scope 对应一个资源 + 一个操作。 */
export const API_KEY_SCOPES = {
  PROJECTS_READ: 'projects.read',
  PROJECTS_PUBLISH: 'projects.publish',
  ASSETS_READ: 'assets.read',
} as const

export type ApiKeyScope = (typeof API_KEY_SCOPES)[keyof typeof API_KEY_SCOPES]

export const apiKeyScopeSchema = z.enum([
  API_KEY_SCOPES.PROJECTS_READ,
  API_KEY_SCOPES.PROJECTS_PUBLISH,
  API_KEY_SCOPES.ASSETS_READ,
])

/** 可生成的 key 前缀：live 生产 / test 测试。 */
export const apiKeyPrefixSchema = z.enum(['sk_live_', 'sk_test_'])

/** 创建 API Key 的请求体。 */
export const createApiKeyBodySchema = z.strictObject({
  name: z.string().trim().min(1, '名称不能为空').max(80),
  prefix: apiKeyPrefixSchema,
  scopes: z.array(apiKeyScopeSchema).min(1, '至少指定一个 scope').max(5),
  expiresInDays: z.number().int().min(30).max(365).optional(),
})

export type CreateApiKeyBody = z.infer<typeof createApiKeyBodySchema>

/** API Key 的非敏感视图（不含明文 keyHash）。 */
export const apiKeyViewSchema = z.strictObject({
  id: z.string().uuid(),
  name: z.string(),
  prefix: z.string(),
  scopes: z.array(apiKeyScopeSchema),
  lastUsedAt: z.string().nullable(),
  expiresAt: z.string().nullable(),
  revokedAt: z.string().nullable(),
  createdAt: z.string(),
})

export type ApiKeyView = z.infer<typeof apiKeyViewSchema>

/** API Key 的敏感视图：只在创建时返回一次，含明文 keyPreview（仅展示一次）。 */
export const apiKeyCreatedViewSchema = apiKeyViewSchema.extend({
  keyPreview: z.string(),
})

export type ApiKeyCreatedView = z.infer<typeof apiKeyCreatedViewSchema>

/** 配额：每用户最多 10 个有效密钥（revoked/expired 不计入）。 */
export const MAX_ACTIVE_API_KEYS_PER_USER = 10
