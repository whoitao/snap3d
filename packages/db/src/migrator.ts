import { readFile } from 'node:fs/promises'

import { migrate } from 'drizzle-orm/node-postgres/migrator'

import type { Database } from './client'
import { guardsFile, migrationsDir } from './env'

type MigrationConnection = {
  db: Database
  pool: { query: (sql: string) => Promise<unknown> }
}

/**
 * 执行 Drizzle 迁移，并幂等应用 schema 无法表达的策略：
 * RLS 基线、项目类型 code 不可变、系统资源禁止物理删除、发布版本外键等。
 */
export async function runMigrations(connection: MigrationConnection): Promise<void> {
  await migrate(connection.db, { migrationsFolder: migrationsDir })

  const guards = await readFile(guardsFile, 'utf8')
  await connection.pool.query(guards)
}
