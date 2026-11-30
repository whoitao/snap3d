import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const packageRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const repoRoot = resolve(packageRoot, '../..')
export const migrationsDir = join(packageRoot, 'migrations')
export const guardsFile = join(packageRoot, 'sql', 'guards.sql')

let envLoaded = false

/**
 * 按仓库根 .env → packages/db/.env 的顺序加载。
 * 使用 Node ≥22 内置 loadEnvFile，不额外引入 dotenv。
 */
export function loadEnv(): void {
  if (envLoaded) return
  envLoaded = true

  for (const file of [join(repoRoot, '.env'), join(packageRoot, '.env')]) {
    if (existsSync(file)) {
      process.loadEnvFile(file)
    }
  }
}

export type DatabaseUrlVariable = 'DATABASE_URL' | 'TEST_DATABASE_URL'

/** 读取数据库连接串；未配置时直接报错，避免静默回退到不存在的实例。 */
export function readDatabaseUrl(name: DatabaseUrlVariable = 'DATABASE_URL'): string {
  loadEnv()

  const url = process.env[name]?.trim()
  if (!url) {
    throw new Error(`缺少环境变量 ${name}，请在仓库根 .env 中配置（参考 .env.example）。`)
  }

  return url
}
