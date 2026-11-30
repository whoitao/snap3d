import type { SessionAudience, SessionUser } from '@snap3d/shared'

/** Bearer API Key 注入到上下文的元信息。 */
export interface ApiKeyPrincipal {
  id: string
  userId: string
  scopes: string[]
}

/** Hono 上下文变量：请求 ID、会话用户与受众由中间件写入。 */
export interface AppEnv {
  Variables: {
    requestId: string
    user: SessionUser
    audience: SessionAudience
    apikey?: ApiKeyPrincipal
  }
}
