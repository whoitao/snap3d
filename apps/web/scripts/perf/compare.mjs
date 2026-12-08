#!/usr/bin/env node
/**
 * V2.1.4 性能对比与回归阈值（D13.8）
 *
 * 读取 run.mjs 产出的两份 JSON（before / after），按节点规模对齐核心指标，
 * 生成 Markdown 报告并在退化超过阈值时输出告警。
 *
 * 默认「非阻断」：告警只打印 ::warning::，退出码仍为 0，适合放进 CI。
 * 本地需要阻断时传 --fail。
 *
 * 用法（仓库根目录）：
 *   node apps/web/scripts/perf/compare.mjs \
 *     --baseline=docs/perf/baseline-v2.0.json \
 *     --current=docs/perf/v2.1.4.json \
 *     --out=docs/perf/v2.1.4-report.md
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')

/**
 * direction：higher 指标越大越好，lower 越小越好。
 * threshold：允许的退化百分比；超过即告警。
 */
const METRICS = [
  { key: 'fpsAvg', label: '平均 FPS', direction: 'higher', threshold: 10, digits: 1 },
  { key: 'fpsP1Low', label: '1% low FPS', direction: 'higher', threshold: 10, digits: 1 },
  { key: 'frameTimeP99Ms', label: 'P99 帧时间', direction: 'lower', threshold: 15, unit: 'ms' },
  { key: 'firstFrameMs', label: '首帧', direction: 'lower', threshold: 25, unit: 'ms' },
  { key: 'glbMs', label: 'GLB 导出', direction: 'lower', threshold: 20, unit: 'ms' },
  { key: 'pngMs', label: 'PNG 导出', direction: 'lower', threshold: 20, unit: 'ms' },
  { key: 'drawCalls', label: 'Draw calls', direction: 'lower', threshold: 10 },
]

function parseArgs(argv) {
  const options = {
    baseline: 'docs/perf/baseline-v2.0.json',
    current: null,
    out: null,
    threshold: null,
    baselineLabel: null,
    currentLabel: null,
    fail: false,
  }
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue
    const [key, value] = raw.slice(2).split('=')
    switch (key) {
      case 'baseline':
        options.baseline = value
        break
      case 'current':
        options.current = value
        break
      case 'out':
        options.out = value
        break
      case 'baseline-label':
        options.baselineLabel = value || null
        break
      case 'current-label':
        options.currentLabel = value || null
        break
      case 'threshold':
        options.threshold = Number.parseFloat(value ?? '')
        if (!Number.isFinite(options.threshold) || options.threshold < 0) {
          throw new Error('--threshold 需要非负数字（百分比）')
        }
        break
      case 'fail':
        options.fail = true
        break
      default:
        throw new Error(`未知参数 --${key}`)
    }
  }
  if (!options.current) throw new Error('缺少 --current=<run.mjs 产出的 JSON>')
  return options
}

function readReport(path) {
  const absolute = resolve(REPO_ROOT, path)
  if (!existsSync(absolute)) throw new Error(`找不到文件：${path}`)
  return JSON.parse(readFileSync(absolute, 'utf8'))
}

function formatValue(metric, value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const digits = metric.digits ?? (Math.abs(value) >= 100 ? 0 : 1)
  return `${value.toFixed(digits)}${metric.unit ? ` ${metric.unit}` : ''}`
}

function formatDelta(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  const sign = value > 0 ? '+' : ''
  return `${sign}${value.toFixed(1)}%`
}

function degradationPercent(metric, baseline, current) {
  if (
    typeof baseline !== 'number' ||
    typeof current !== 'number' ||
    !Number.isFinite(baseline) ||
    !Number.isFinite(current) ||
    baseline === 0
  ) {
    return null
  }
  const raw = ((current - baseline) / Math.abs(baseline)) * 100
  return metric.direction === 'higher' ? -raw : raw
}

function describeValue(value) {
  if (value === null || value === undefined || value === '') return '—'
  return String(value)
}

function normalizeRenderer(renderer) {
  return String(renderer ?? '')
    .trim()
    .toLowerCase()
}

/**
 * 基线与本次必须在同一渲染器下才有可比性（例如 Metal 硬件 GPU vs CI 的 SwiftShader 软件渲染，
 * 帧时间会相差一个数量级以上）。任一侧缺失时不做判定，避免误杀历史基线。
 */
function compareRenderers(baselineEnv, currentEnv) {
  const before = normalizeRenderer(baselineEnv?.renderer)
  const after = normalizeRenderer(currentEnv?.renderer)
  return { comparable: !before || !after || before === after, before, after }
}

function buildReport({ baseline, current, options }) {
  const warnings = []
  const nodes = [
    ...new Set([
      ...baseline.results.map((result) => result.requestedNodes),
      ...current.results.map((result) => result.requestedNodes),
    ]),
  ].sort((a, b) => a - b)

  const lines = []
  const baselineEnv = baseline.environment ?? {}
  const currentEnv = current.environment ?? {}
  const rendererCheck = compareRenderers(baselineEnv, currentEnv)
  const baselineLabel = options.baselineLabel ?? baseline.label ?? 'baseline'
  const currentLabel = options.currentLabel ?? current.label ?? 'current'
  const sceneVersion =
    current.sceneVersion ?? current.results?.[0]?.fixture?.schemaVersion ?? '未知'

  lines.push(`# 性能对比：${baselineLabel} → ${currentLabel}`)
  lines.push('')
  lines.push(`生成时间：${new Date().toISOString()}`)
  lines.push('')
  lines.push('## 环境与版本')
  lines.push('')
  lines.push('| 项 | 基线 | 本次 |')
  lines.push('| --- | --- | --- |')
  lines.push(`| 标签 | ${baselineLabel} | ${currentLabel} |`)
  lines.push(
    `| 生成时间 | ${describeValue(baseline.generatedAt)} | ${describeValue(current.generatedAt)} |`,
  )
  lines.push(
    `| Git commit | ${describeValue(baselineEnv.git?.commit)} | ${describeValue(currentEnv.git?.commit)} |`,
  )
  lines.push(
    `| 工作区 dirty | ${describeValue(baselineEnv.git?.dirty)} | ${describeValue(currentEnv.git?.dirty)} |`,
  )
  lines.push(
    `| Scene 版本（fixture schemaVersion） | ${describeValue(baseline.sceneVersion)} | ${describeValue(sceneVersion)} |`,
  )
  lines.push(`| OS | ${describeValue(baselineEnv.os)} | ${describeValue(currentEnv.os)} |`)
  lines.push(`| CPU | ${describeValue(baselineEnv.cpu)} | ${describeValue(currentEnv.cpu)} |`)
  lines.push(`| Node | ${describeValue(baselineEnv.node)} | ${describeValue(currentEnv.node)} |`)
  lines.push(
    `| 浏览器 | ${describeValue(baselineEnv.chrome)} | ${describeValue(currentEnv.chrome)} |`,
  )
  lines.push(
    `| GPU/Renderer | ${describeValue(baselineEnv.renderer)} | ${describeValue(currentEnv.renderer)} |`,
  )
  lines.push('')

  if (!rendererCheck.comparable) {
    lines.push('> ⚠️ 基线与本次渲染器不一致，数值不可横向比较，已跳过阈值判定。')
    lines.push(`> 基线：${describeValue(baselineEnv.renderer)}`)
    lines.push(`> 本次：${describeValue(currentEnv.renderer)}`)
    lines.push('')
  }

  const thresholds = Object.fromEntries(
    METRICS.map((metric) => [metric.key, options.threshold ?? metric.threshold]),
  )

  for (const node of nodes) {
    const before = baseline.results.find((result) => result.requestedNodes === node)
    const after = current.results.find((result) => result.requestedNodes === node)
    lines.push(`## ${node} 节点`)
    lines.push('')
    if (!before || !after) {
      lines.push(
        `本次或基线缺少 ${node} 节点数据（基线：${before ? '有' : '无'}，本次：${after ? '有' : '无'}），跳过。`,
      )
      lines.push('')
      continue
    }

    lines.push('| 指标 | 基线 | 本次 | 变化 | 阈值 | 判定 |')
    lines.push('| --- | ---: | ---: | ---: | ---: | --- |')
    for (const metric of METRICS) {
      const baselineValue = before.aggregate?.[metric.key]
      const currentValue = after.aggregate?.[metric.key]
      const rawDelta =
        typeof baselineValue === 'number' && typeof currentValue === 'number'
          ? ((currentValue - baselineValue) / Math.abs(baselineValue || 1)) * 100
          : null
      const degradation = degradationPercent(metric, baselineValue, currentValue)
      const threshold = thresholds[metric.key]
      let verdict = '—'
      if (degradation !== null) {
        if (!rendererCheck.comparable) {
          verdict = '—（渲染器不同）'
        } else if (degradation > threshold) {
          verdict = '⚠️ 超阈值'
          warnings.push(
            `${node} 节点 · ${metric.label} 退化 ${degradation.toFixed(1)}%（阈值 ${threshold}%）：` +
              `${formatValue(metric, baselineValue)} → ${formatValue(metric, currentValue)}`,
          )
        } else {
          verdict = 'ok'
        }
      }
      lines.push(
        `| ${metric.label} | ${formatValue(metric, baselineValue)} | ` +
          `${formatValue(metric, currentValue)} | ${formatDelta(rawDelta)} | ` +
          `${threshold}% | ${verdict} |`,
      )
    }
    lines.push('')

    const deviations = after.deviationPercent ?? {}
    const unstable = Object.entries(deviations).filter(
      ([name, value]) => ['fpsAvg', 'fpsP1Low'].includes(name) && value > 10,
    )
    lines.push(
      `重复稳定性：本次最大偏差 ${Number(after.maxDeviationPercent ?? 0).toFixed(1)}%` +
        (unstable.length > 0
          ? `；核心指标超过 10% 波动：${unstable
              .map(([name, value]) => `${name} ${Number(value).toFixed(1)}%`)
              .join('、')}`
          : ''),
    )
    lines.push('')
  }

  lines.push('## 判定')
  lines.push('')
  if (!rendererCheck.comparable) {
    lines.push('基线与本次渲染器不一致，已跳过阈值判定，不产生告警。')
    lines.push(
      '如需真实回归对比，请在相同渲染环境（同 GPU 或同软件渲染）采集 baseline 后重新对比。',
    )
  } else if (warnings.length === 0) {
    lines.push('所有指标均在阈值内。')
  } else {
    lines.push(`发现 ${warnings.length} 项超过阈值，请先排查机器负载/散热，再看代码改动：`)
    lines.push('')
    for (const warning of warnings) lines.push(`- ${warning}`)
  }
  lines.push('')
  lines.push('> 本报告由 `apps/web/scripts/perf/compare.mjs` 生成；CI 中该任务非阻断，仅告警。')

  return { markdown: `${lines.join('\n')}\n`, warnings, comparable: rendererCheck.comparable }
}

function main() {
  const options = parseArgs(process.argv.slice(2))
  const baseline = readReport(options.baseline)
  const current = readReport(options.current)
  const { markdown, warnings, comparable } = buildReport({ baseline, current, options })

  if (options.out) {
    const outPath = resolve(REPO_ROOT, options.out)
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, markdown, 'utf8')
    console.log(`[perf-compare] 已写入 ${outPath}`)
  } else {
    process.stdout.write(markdown)
  }

  for (const warning of warnings) {
    console.warn(`::warning title=性能回归::${warning}`)
  }
  if (!comparable) {
    console.log('[perf-compare] 渲染器不一致，已跳过阈值判定。')
  } else if (warnings.length > 0) {
    console.warn(`[perf-compare] ${warnings.length} 项超过阈值（默认非阻断）。`)
    if (options.fail) process.exitCode = 1
  } else {
    console.log('[perf-compare] 所有指标在阈值内。')
  }
}

main()
