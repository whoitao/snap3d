import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

import * as schema from './schema'

export type Database = ReturnType<typeof createDatabase>['db']

/**
 * 托管数据库（Supabase 等）要求 TLS。未显式配置 sslmode 时，
 * 非本地地址默认启用 TLS；Supabase 证书链不在 Node 默认信任列表，
 * 因此使用 rejectUnauthorized: false，需要严格校验时在连接串显式配置
 * sslmode=verify-full 并提供 sslrootcert。
 */
function resolveSsl(connectionString: string): boolean | { rejectUnauthorized: false } | undefined {
  try {
    const url = new URL(connectionString)
    const mode = url.searchParams.get('sslmode')

    if (mode === 'disable') return false
    if (mode) return undefined

    const host = url.hostname
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return undefined

    return { rejectUnauthorized: false }
  } catch {
    return undefined
  }
}

export function createDatabase(connectionString: string) {
  const pool = new Pool({
    connectionString,
    ssl: resolveSsl(connectionString),
    // Supabase pooler 对连接数敏感，脚本与 API 都使用小池。
    max: 3,
    connectionTimeoutMillis: 8000,
    idleTimeoutMillis: 10_000,
  })
  const db = drizzle(pool, { schema })

  return { pool, db }
}

let pool: Pool | undefined
let database: Database | undefined

/** 惰性连接：API 启动不因数据库暂时不可达而崩溃，/readyz 负责探测。 */
export function getDatabase(): Database {
  if (database) return database

  const connectionString = process.env.DATABASE_URL?.trim()
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured')
  }

  const connection = createDatabase(connectionString)
  pool = connection.pool
  database = connection.db
  return database
}

export function getPool(): Pool {
  getDatabase()
  if (!pool) throw new Error('Database pool is not initialized')
  return pool
}

export async function closeDatabase(): Promise<void> {
  await pool?.end()
  pool = undefined
  database = undefined
}

export { schema }
