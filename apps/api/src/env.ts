import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { z } from 'zod'

/** 空字符串按未配置处理，便于直接复用 .env.example。 */
const optionalString = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().min(1).optional(),
)

/** 环境变量在启动时用 Zod 校验。 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  ADMIN_ORIGIN: z.string().url().default('http://localhost:3000'),
  WEB_ORIGIN: z.string().url().default('http://localhost:3002'),
  DATABASE_URL: optionalString,
  SESSION_SECRET: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().min(16).optional(),
  ),
  COOKIE_DOMAIN: optionalString,
  SUPABASE_URL: z.preprocess(
    (value) => (value === '' ? undefined : value),
    z.string().url().optional(),
  ),
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  STORAGE_BUCKET: optionalString,
})

export type Env = z.infer<typeof envSchema>

/**
 * 启动时加载仓库根目录的 .env（Node ≥22 内置 loadEnvFile，不引入 dotenv）。
 * 已存在的进程环境变量优先，不会被文件覆盖。
 */
export function bootstrapEnv(): void {
  const here = dirname(fileURLToPath(import.meta.url))
  const candidates = [
    resolve(here, '../../../.env'),
    resolve(process.cwd(), '../../.env'),
    resolve(process.cwd(), '.env'),
  ]

  for (const file of candidates) {
    if (!existsSync(file)) continue
    process.loadEnvFile(file)
    return
  }
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(source)

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ')
    throw new Error(`Invalid environment variables: ${details}`)
  }

  return result.data
}
