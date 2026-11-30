import { createDatabase } from './client'
import { readDatabaseUrl } from './env'

if (process.env.NODE_ENV === 'production') {
  throw new Error('禁止在生产环境执行数据库重置')
}

const connection = createDatabase(readDatabaseUrl())

try {
  // 同时清空 Drizzle 迁移记录，保证空库可以重新执行全部迁移
  await connection.pool.query('drop schema if exists drizzle cascade')
  await connection.pool.query('drop schema public cascade')
  await connection.pool.query('create schema public')
  console.log('已重置 public / drizzle schema。请继续执行 migrate 与 seed。')
} catch (error) {
  console.error('重置失败：', error)
  process.exitCode = 1
} finally {
  await connection.pool.end()
}
