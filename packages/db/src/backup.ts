import { spawn } from 'node:child_process'
import { mkdir, stat } from 'node:fs/promises'
import { join } from 'node:path'

import { Client } from 'pg'

import { loadEnv, repoRoot, readDatabaseUrl } from './env'

type ConnectionParts = {
  host: string
  port: string
  user: string
  password: string
  database: string
  sslmode: string
}

function parseConnection(connectionString: string): ConnectionParts {
  const url = new URL(connectionString)
  return {
    host: url.hostname,
    port: url.port || '5432',
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.replace(/^\//, '') || 'postgres',
    sslmode: url.searchParams.get('sslmode') ?? 'require',
  }
}

function connectionEnv(parts: ConnectionParts): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PGPASSWORD: parts.password,
    PGSSLMODE: parts.sslmode,
  }
}

function run(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr })
      else reject(new Error(`${command} 退出码 ${code}\n${stderr.slice(0, 1200)}`))
    })
  })
}

async function createTemporaryDatabase(parts: ConnectionParts, name: string): Promise<void> {
  const client = new Client({
    host: parts.host,
    port: Number(parts.port),
    user: parts.user,
    password: parts.password,
    database: 'postgres',
    ssl: { rejectUnauthorized: false },
  })

  await client.connect()
  try {
    await client.query(`CREATE DATABASE "${name}"`)
  } finally {
    await client.end()
  }
}

async function resetPublicSchema(parts: ConnectionParts, database: string): Promise<void> {
  const client = new Client({
    host: parts.host,
    port: Number(parts.port),
    user: parts.user,
    password: parts.password,
    database,
    ssl: { rejectUnauthorized: false },
  })

  await client.connect()
  try {
    await client.query('drop schema if exists public cascade')
  } finally {
    await client.end()
  }
}

async function dropTemporaryDatabase(parts: ConnectionParts, name: string): Promise<void> {
  const client = new Client({
    host: parts.host,
    port: Number(parts.port),
    user: parts.user,
    password: parts.password,
    database: 'postgres',
    ssl: { rejectUnauthorized: false },
  })

  await client.connect()
  try {
    await client.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`)
  } finally {
    await client.end()
  }
}

async function countRestoredRows(parts: ConnectionParts, database: string) {
  const client = new Client({
    host: parts.host,
    port: Number(parts.port),
    user: parts.user,
    password: parts.password,
    database,
    ssl: { rejectUnauthorized: false },
  })

  await client.connect()
  try {
    const result = await client.query<{
      roles: string
      users: string
      project_types: string
    }>(
      `select
         (select count(*) from public.roles)::text as roles,
         (select count(*) from public.users)::text as users,
         (select count(*) from public.project_types)::text as project_types`,
    )
    return result.rows[0]
  } finally {
    await client.end()
  }
}

async function main(): Promise<void> {
  loadEnv()

  const parts = parseConnection(readDatabaseUrl())
  const env = connectionEnv(parts)
  const backupDir = join(repoRoot, '.artifacts', 'backups')
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupFile = join(backupDir, `snap3d-${stamp}.dump`)

  await mkdir(backupDir, { recursive: true })

  await run(
    'pg_dump',
    [
      '--host',
      parts.host,
      '--port',
      parts.port,
      '--username',
      parts.user,
      '--dbname',
      parts.database,
      '--schema=public',
      '--format=custom',
      '--no-owner',
      '--no-privileges',
      '--file',
      backupFile,
    ],
    env,
  )

  const { size } = await stat(backupFile)
  const listing = await run('pg_restore', ['--list', backupFile], env)
  const hasTables = ['roles', 'users', 'project_types', 'projects', 'project_versions'].every(
    (table) => listing.stdout.includes(`TABLE public ${table} `),
  )

  if (!hasTables) {
    throw new Error('备份校验失败：pg_restore --list 未找到核心表')
  }

  const restoreDb = `snap3d_restore_${Date.now()}`
  let restored: Awaited<ReturnType<typeof countRestoredRows>> | undefined

  try {
    await createTemporaryDatabase(parts, restoreDb)
    await resetPublicSchema(parts, restoreDb)
    await run(
      'pg_restore',
      [
        '--host',
        parts.host,
        '--port',
        parts.port,
        '--username',
        parts.user,
        '--dbname',
        restoreDb,
        '--no-owner',
        '--no-privileges',
        '--exit-on-error',
        backupFile,
      ],
      env,
    )
    restored = await countRestoredRows(parts, restoreDb)
  } finally {
    await dropTemporaryDatabase(parts, restoreDb).catch((error) => {
      console.warn(`临时恢复库 ${restoreDb} 清理失败：`, error)
    })
  }

  console.log(`备份完成：${backupFile}（${(size / 1024).toFixed(1)} KB）`)
  console.log(
    `恢复演练通过：临时库 ${restoreDb} 已恢复并校验，roles=${restored?.roles} users=${restored?.users} project_types=${restored?.project_types}`,
  )
}

main().catch((error) => {
  console.error('备份 / 恢复演练失败：', error)
  process.exitCode = 1
})
