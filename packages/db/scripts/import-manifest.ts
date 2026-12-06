/**
 * C4：首期内容包 manifest 导入（默认 dry-run）。
 *
 * 用法（仓库根或 packages/db 下均可）：
 *   pnpm --filter @snap3d/db import:manifest                     # 连库 dry-run
 *   pnpm --filter @snap3d/db import:manifest -- --validate-only  # 不连库，只校验 JSON
 *   pnpm --filter @snap3d/db import:manifest -- --dir=content/v2-manifest
 *   pnpm --filter @snap3d/db import:manifest -- --apply          # 确认后写库
 *
 * 幂等：以 manifest.key 对应 asset_presets.key；存在则更新，内容一致则 unchanged。
 * 缩略图不在 Node 侧生成，apply 后由后台批量导入弹窗在浏览器内补渲染并上传。
 */
import { readFile, readdir } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'

import {
  ASSET_MANIFEST_LOCALES,
  assetManifestEntrySchema,
  type AssetManifestEntry,
  type AssetManifestItemError,
} from '@snap3d/shared'

const APPLY = process.argv.includes('--apply')
const VALIDATE_ONLY = process.argv.includes('--validate-only')

function flagValue(name: string): string | undefined {
  const prefix = `--${name}=`
  const match = process.argv.find((arg) => arg.startsWith(prefix))
  if (match) return match.slice(prefix.length)
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

async function findRepoRoot(start: string): Promise<string> {
  let current = resolve(start)
  for (;;) {
    try {
      await readFile(join(current, 'pnpm-workspace.yaml'))
      return current
    } catch {
      const parent = dirname(current)
      if (parent === current) throw new Error('未找到 pnpm-workspace.yaml，无法定位仓库根目录')
      current = parent
    }
  }
}

interface FileManifest {
  file: string
  raw?: unknown
  entry?: AssetManifestEntry
  errors: AssetManifestItemError[]
}

async function loadManifests(
  directory: string,
): Promise<{ files: string[]; items: FileManifest[] }> {
  const files = (await readdir(directory))
    .filter((name) => name.endsWith('.json'))
    .sort((a, b) => a.localeCompare(b))
  const items: FileManifest[] = []

  for (const file of files) {
    const path = join(directory, file)
    let raw: unknown
    try {
      raw = JSON.parse(await readFile(path, 'utf8'))
    } catch (error) {
      items.push({
        file,
        errors: [{ path: '$', message: `JSON 解析失败：${(error as Error).message}` }],
      })
      continue
    }

    const parsed = assetManifestEntrySchema.safeParse(raw)
    if (!parsed.success) {
      items.push({
        file,
        raw,
        errors: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      })
      continue
    }

    const errors: AssetManifestItemError[] = []
    if (`${parsed.data.key}.json` !== file) {
      errors.push({
        path: 'key',
        message: `文件名应为 ${parsed.data.key}.json，实际为 ${file}`,
      })
    }
    items.push({ file, raw, entry: parsed.data, errors })
  }

  const seen = new Map<string, string>()
  for (const item of items) {
    if (!item.entry) continue
    const previous = seen.get(item.entry.key)
    if (previous) {
      item.errors.push({
        path: 'key',
        message: `key 与 ${previous} 重复`,
      })
    } else {
      seen.set(item.entry.key, item.file)
    }
  }

  return { files, items }
}

function printIssues(file: string, errors: AssetManifestItemError[]) {
  for (const error of errors) {
    console.error(`  ✗ ${file} ${error.path}: ${error.message}`)
  }
}

async function main() {
  const root = await findRepoRoot(process.cwd())
  const directory = resolve(root, flagValue('dir') ?? 'content/v2-manifest')
  const { files, items } = await loadManifests(directory)

  console.log(
    `[import-manifest] mode=${APPLY ? 'apply' : 'dry-run'}${VALIDATE_ONLY ? '(validate-only)' : ''} dir=${directory} files=${files.length}`,
  )

  if (files.length === 0) {
    console.error('[import-manifest] 目录中没有 JSON manifest')
    process.exitCode = 1
    return
  }

  const invalid = items.filter((item) => item.errors.length > 0)
  const valid = items.filter((item) => item.errors.length === 0 && item.entry)

  for (const item of invalid) printIssues(item.file, item.errors)

  const rooms = new Map<string, number>()
  const locales = new Set<string>()
  let nodeTotal = 0
  for (const item of valid) {
    const entry = item.entry!
    if (entry.room) rooms.set(entry.room, (rooms.get(entry.room) ?? 0) + 1)
    for (const locale of ASSET_MANIFEST_LOCALES) {
      if (entry.name[locale]) locales.add(locale)
    }
    if (entry.geometry.kind === 'composite') nodeTotal += entry.geometry.nodes.length
  }

  const roomSummary = [...rooms.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([room, count]) => `${room}=${count}`)
    .join(' ')
  console.log(
    `[import-manifest] 静态校验：valid=${valid.length} invalid=${invalid.length} 语言=${locales.size} 组合节点合计=${nodeTotal} ${roomSummary}`,
  )

  if (invalid.length > 0) {
    process.exitCode = 1
    return
  }

  if (VALIDATE_ONLY) {
    console.log(
      '[import-manifest] validate-only 完成：未连接数据库，分类白名单/材质目录/三角面预算/已有行差异未检查。',
    )
    return
  }

  const { closeDatabase, getDatabase } = await import('../src/client')
  const { loadEnv } = await import('../src/env')
  const { importAssetManifests } = await import('../src/asset-manifest-import')

  loadEnv()
  const db = getDatabase()
  try {
    const result = await importAssetManifests(
      db,
      valid.map((item) => item.raw),
      APPLY,
    )

    for (const item of result.results) {
      const suffix = item.id ? ` id=${item.id}` : ''
      console.log(`  ${item.action.padEnd(9)} ${item.key}${suffix}`)
      if (item.errors) printIssues(item.key, item.errors)
    }

    const { summary } = result
    console.log(
      `[import-manifest] summary total=${summary.total} create=${summary.create} update=${summary.update} unchanged=${summary.unchanged} error=${summary.error}`,
    )

    if (result.summary.error > 0) {
      console.error('[import-manifest] 存在校验错误，未写库。')
      process.exitCode = 1
      return
    }

    if (APPLY) {
      if (summary.create + summary.update === 0) {
        console.log('[import-manifest] 全部条目已是最新，无需写入。')
      } else {
        console.log(
          '[import-manifest] 已写库。缩略图未生成：请打开后台素材面板的批量导入，在浏览器内补生成后上传。',
        )
      }
    } else {
      console.log('[import-manifest] dry-run 完成，未写库。确认清单后加 --apply。')
    }
  } catch (error) {
    const code =
      (error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code
    if (code === '42703') {
      console.error(
        '[import-manifest] 目标数据库缺少 C2/C1b 字段（source/review_status/bbox/anchors/metrics 等）。请先应用 0010_asset_meta.sql；本次未写库。',
      )
      process.exitCode = 1
      return
    }
    throw error
  } finally {
    await closeDatabase()
  }
}

main().catch((error) => {
  console.error('[import-manifest] 失败', error)
  process.exitCode = 1
})
