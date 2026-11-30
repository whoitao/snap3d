import { createDatabase } from './client'
import { readDatabaseUrl } from './env'
import { runMigrations } from './migrator'

let connection: ReturnType<typeof createDatabase> | undefined

try {
  connection = createDatabase(readDatabaseUrl())
  await runMigrations(connection)
  console.log('迁移完成：业务表、约束、RLS 基线与数据库守卫已就绪。')
} catch (error) {
  console.error('迁移失败：', error)
  process.exitCode = 1
} finally {
  await connection?.pool.end()
}
