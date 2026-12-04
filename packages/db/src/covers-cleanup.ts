import { getDatabase, closeDatabase, type Database } from './client'
import { loadEnv } from './env'
import { projectVersions, projects } from './schema'
import { listCoverObjects, removePublicImage, type StorageObjectInfo } from './storage'

/** 默认安全窗口：封面对象创建满 2 小时后才允许清理，覆盖发布与在途上传的间隔。 */
export const DEFAULT_MIN_AGE_HOURS = 2

export interface CoverCleanupPlan {
  candidates: StorageObjectInfo[]
  referenceCount: number
  skippedReferenced: number
  skippedRecent: number
  skippedUnknownAge: number
  skippedInvalid: number
}

export interface CoverCleanupReport {
  dryRun: boolean
  minAgeHours: number
  scanned: number
  referenced: number
  candidates: number
  deleted: number
  failed: number
  failures: Array<{ path: string; message: string }>
  skippedReferenced: number
  skippedRecent: number
  skippedUnknownAge: number
  skippedInvalid: number
}

/**
 * 只接受公开桶里的封面相对路径，并去掉响应里可能追加的 `?v=`。
 * 其他前缀、绝对 URL 与包含 `..` 的路径一律拒绝，避免清理误伤。
 */
export function normalizeCoverPath(value: string | null | undefined): string | null {
  const trimmed = value?.trim()
  if (!trimmed) return null

  const path = trimmed.split('?')[0] ?? ''
  if (!path.startsWith('covers/') || path.includes('..')) return null
  return path
}

function objectCreatedAt(object: StorageObjectInfo): number | null {
  const raw = object.createdAt ?? object.updatedAt
  if (!raw) return null
  const time = Date.parse(raw)
  return Number.isFinite(time) ? time : null
}

/**
 * 纯规划：从存储对象中筛出「未被任何项目/版本引用、且创建时间早于安全窗口」的封面。
 * 不执行删除，便于 CLI dry-run 与单测。
 */
export function planCoverCleanup(
  objects: readonly StorageObjectInfo[],
  references: readonly (string | null | undefined)[],
  options: { minAgeHours?: number; now?: Date } = {},
): CoverCleanupPlan {
  const minAgeHours = options.minAgeHours ?? DEFAULT_MIN_AGE_HOURS
  if (!Number.isFinite(minAgeHours) || minAgeHours < 0) {
    throw new Error(`安全窗口必须是非负小时数：${minAgeHours}`)
  }

  const now = options.now?.getTime() ?? Date.now()
  const cutoff = now - minAgeHours * 60 * 60 * 1000
  const referenced = new Set(
    references.map((item) => normalizeCoverPath(item)).filter((item): item is string => !!item),
  )

  const plan: CoverCleanupPlan = {
    candidates: [],
    referenceCount: referenced.size,
    skippedReferenced: 0,
    skippedRecent: 0,
    skippedUnknownAge: 0,
    skippedInvalid: 0,
  }

  for (const object of objects) {
    const path = normalizeCoverPath(object.path)
    if (!path || path.endsWith('/')) {
      plan.skippedInvalid += 1
      continue
    }
    if (referenced.has(path)) {
      plan.skippedReferenced += 1
      continue
    }

    const createdAt = objectCreatedAt(object)
    if (createdAt === null) {
      plan.skippedUnknownAge += 1
      continue
    }
    if (createdAt > cutoff) {
      plan.skippedRecent += 1
      continue
    }

    plan.candidates.push({ ...object, path })
  }

  return plan
}

/**
 * 逐条删除候选；单条失败只记录并继续，最后汇总删除数与失败数。
 * dryRun 时完全不调用删除函数。
 */
export async function applyCoverCleanup(
  plan: CoverCleanupPlan,
  options: {
    dryRun: boolean
    minAgeHours: number
    remove: (path: string) => Promise<void>
  },
): Promise<CoverCleanupReport> {
  const failures: CoverCleanupReport['failures'] = []
  let deleted = 0

  if (!options.dryRun) {
    for (const object of plan.candidates) {
      try {
        await options.remove(object.path)
        deleted += 1
      } catch (error) {
        failures.push({
          path: object.path,
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
  }

  return {
    dryRun: options.dryRun,
    minAgeHours: options.minAgeHours,
    scanned:
      plan.candidates.length +
      plan.skippedInvalid +
      plan.skippedReferenced +
      plan.skippedRecent +
      plan.skippedUnknownAge,
    referenced: plan.referenceCount,
    candidates: plan.candidates.length,
    deleted,
    failed: failures.length,
    failures,
    skippedReferenced: plan.skippedReferenced,
    skippedRecent: plan.skippedRecent,
    skippedUnknownAge: plan.skippedUnknownAge,
    skippedInvalid: plan.skippedInvalid,
  }
}

/** 两类引用都来自已有记录，只读取、不修改任何版本。 */
export async function collectCoverReferences(db: Database): Promise<string[]> {
  const [versionRows, projectRows] = await Promise.all([
    db.selectDistinct({ thumbnailUrl: projectVersions.thumbnailUrl }).from(projectVersions),
    db.selectDistinct({ thumbnailUrl: projects.thumbnailUrl }).from(projects),
  ])

  return [...versionRows, ...projectRows]
    .map((row) => row.thumbnailUrl)
    .filter((value): value is string => typeof value === 'string' && value.length > 0)
}

interface CliOptions {
  apply: boolean
  minAgeHours: number
  help: boolean
}

const USAGE = `用法：pnpm --filter @snap3d/db cleanup:covers -- [选项]

默认 dry-run，只列出将被清理的 covers/ 孤儿封面，不删除。

选项：
  --apply                 实际删除（省略时为 dry-run）
  --min-age-hours <小时>  安全窗口，默认 ${DEFAULT_MIN_AGE_HOURS} 小时，最小 1 小时
  --help                  显示帮助

示例：
  pnpm --filter @snap3d/db cleanup:covers
  pnpm --filter @snap3d/db cleanup:covers -- --apply --min-age-hours 6
`

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    apply: false,
    minAgeHours: DEFAULT_MIN_AGE_HOURS,
    help: false,
  }

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--') {
      continue
    }
    if (arg === '--apply') {
      options.apply = true
      continue
    }
    if (arg === '--dry-run') {
      options.apply = false
      continue
    }
    if (arg === '--help' || arg === '-h') {
      options.help = true
      continue
    }
    if (arg === '--min-age-hours') {
      const value = Number(argv[index + 1])
      if (!Number.isFinite(value) || value < 1) {
        throw new Error('--min-age-hours 必须是 ≥ 1 的小时数')
      }
      options.minAgeHours = value
      index += 1
      continue
    }
    throw new Error(`未知参数：${arg}`)
  }

  return options
}

async function main(): Promise<void> {
  loadEnv()
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(USAGE)
    return
  }

  const db = getDatabase()
  try {
    const [objects, references] = await Promise.all([
      listCoverObjects(),
      collectCoverReferences(db),
    ])
    const plan = planCoverCleanup(objects, references, {
      minAgeHours: options.minAgeHours,
    })

    // 扫描可能耗时较长；删除前再读一次引用，缩小“刚发布完成”与清理之间的竞态窗口。
    const latestReferences = new Set(
      (await collectCoverReferences(db))
        .map((item) => normalizeCoverPath(item))
        .filter((item): item is string => !!item),
    )
    const beforeRefresh = plan.candidates.length
    plan.candidates = plan.candidates.filter((object) => !latestReferences.has(object.path))
    plan.skippedReferenced += beforeRefresh - plan.candidates.length

    console.log(
      `[covers-cleanup] 模式=${options.apply ? 'apply' : 'dry-run'} ` +
        `安全窗口=${options.minAgeHours}h 扫描=${objects.length} ` +
        `引用=${plan.referenceCount} 候选=${plan.candidates.length} ` +
        `跳过：引用=${plan.skippedReferenced} 近期=${plan.skippedRecent} ` +
        `未知时间=${plan.skippedUnknownAge} 非法=${plan.skippedInvalid}`,
    )

    if (plan.candidates.length > 0) {
      console.log('[covers-cleanup] 待清理清单：')
      for (const object of plan.candidates) {
        console.log(`  - ${object.path} (created ${object.createdAt ?? 'unknown'})`)
      }
    }

    const report = await applyCoverCleanup(plan, {
      dryRun: !options.apply,
      minAgeHours: options.minAgeHours,
      remove: (path) => removePublicImage(path, 'covers'),
    })

    console.log(
      `[covers-cleanup] 完成：dryRun=${report.dryRun} 候选=${report.candidates} ` +
        `删除=${report.deleted} 失败=${report.failed}`,
    )
    if (report.failures.length > 0) {
      for (const failure of report.failures) {
        console.error(`  ! ${failure.path}: ${failure.message}`)
      }
      process.exitCode = 1
    }
    if (report.dryRun && report.candidates > 0) {
      console.log('[covers-cleanup] 以上为 dry-run，未删除任何文件；确认后加 --apply。')
    }
  } finally {
    await closeDatabase()
  }
}

if (process.argv[1]?.endsWith('covers-cleanup.ts')) {
  main().catch((error) => {
    console.error('[covers-cleanup] 执行失败：', error)
    process.exitCode = 1
  })
}
