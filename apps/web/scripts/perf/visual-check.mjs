#!/usr/bin/env node
/**
 * 视觉一致性对拍（D13.4 合批 / D13.3 实例化 / D13.5 LOD）。
 *
 * 场景：
 * - instancing: /perf?render=raw&geometry=shared  vs render=optimized&geometry=shared
 * - batch:      /perf?render=raw&geometry=unique  vs render=optimized&geometry=unique
 * - lod:        /perf/lod?preview=0（全精度）      vs /perf/lod?preview=1（预览档）
 *
 * 每个场景固定相机、关闭自动旋转，等场景稳定后按 canvas 包围盒截图，
 * 再在页面内逐像素比较。截图和 JSON 默认写到 docs/perf/ 下。
 *
 * 用法：
 *   node apps/web/scripts/perf/visual-check.mjs --scenario=batch --nodes=500
 *   node apps/web/scripts/perf/visual-check.mjs --scenario=lod
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  canvasRect,
  evaluate,
  launchChrome,
  openPage,
  pixelDiff,
  screenshotCanvas,
  sleep,
  waitFor,
} from './harness.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')
const DEFAULT_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

function parseArgs(argv) {
  const options = {
    scenario: 'batch',
    nodes: 500,
    wait: 6000,
    baseUrl: process.env.PERF_BASE_URL ?? 'http://localhost:3002',
    chrome: process.env.CHROME_PATH ?? DEFAULT_CHROME,
    out: null,
    shotsDir: 'docs/perf/screenshots',
    keepOpen: false,
  }
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue
    const [key, value] = raw.slice(2).split('=')
    switch (key) {
      case 'scenario':
        options.scenario = value
        break
      case 'nodes':
        options.nodes = Math.max(10, Number.parseInt(value ?? '500', 10))
        break
      case 'wait':
        options.wait = Math.max(1000, Number.parseInt(value ?? '6000', 10))
        break
      case 'out':
        options.out = value
        break
      case 'shots-dir':
        options.shotsDir = value
        break
      case 'base-url':
        options.baseUrl = value
        break
      case 'chrome':
        options.chrome = value
        break
      case 'keep-open':
        options.keepOpen = true
        break
      default:
        throw new Error(`未知参数 --${key}`)
    }
  }
  if (!['instancing', 'batch', 'lod'].includes(options.scenario)) {
    throw new Error('--scenario 只支持 instancing / batch / lod')
  }
  return options
}

function scenarioUrls(baseUrl, scenario, nodes) {
  if (scenario === 'lod') {
    return {
      a: { label: 'full', url: `${baseUrl}/perf/lod?preview=0` },
      b: { label: 'preview', url: `${baseUrl}/perf/lod?preview=1` },
    }
  }
  const geometry = scenario === 'instancing' ? 'shared' : 'unique'
  const base = `${baseUrl}/perf?nodes=${nodes}&duration=3&warmup=0&geometry=${geometry}&autorotate=0`
  return {
    a: { label: 'raw', url: `${base}&render=raw` },
    b: { label: 'optimized', url: `${base}&render=optimized` },
  }
}

async function navigate(client, url, scenario, waitMs) {
  const loaded = client.once('Page.loadEventFired')
  await client.send('Page.navigate', { url })
  await Promise.race([loaded, sleep(30_000)])
  await waitFor(
    async () =>
      evaluate(
        client,
        `(() => {
          const canvas = document.querySelector('canvas');
          return Boolean(canvas && canvas.width > 0 && canvas.height > 0);
        })()`,
      ),
    { timeoutMs: 60_000, intervalMs: 300, label: `canvas ${url}` },
  )
  if (scenario === 'lod') {
    await waitFor(async () => evaluate(client, 'window.__SNAP3D_LOD_DONE__ === true'), {
      timeoutMs: 30_000,
      intervalMs: 200,
      label: 'LOD 场景就绪',
    })
    await sleep(800)
  } else {
    await sleep(waitMs)
  }
  const rect = await canvasRect(client)
  if (!rect) throw new Error('找不到 canvas 尺寸')
  const screenshot = await screenshotCanvas(client, rect)
  const lod =
    scenario === 'lod' ? await evaluate(client, 'window.__SNAP3D_LOD_RESULT__ ?? null') : null
  return { rect, screenshot, lod }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const urls = scenarioUrls(baseUrl, options.scenario, options.nodes)
  const suffix = options.scenario === 'lod' ? 'lod' : `${options.scenario}-${options.nodes}`
  const outPath = resolve(REPO_ROOT, options.out ?? `docs/perf/v2.1.4-visual-${suffix}.json`)
  const shotsDir = resolve(REPO_ROOT, options.shotsDir)
  mkdirSync(shotsDir, { recursive: true })

  let chrome = null
  let client = null
  try {
    chrome = await launchChrome(options.chrome)
    console.log(`[visual] Chrome ${chrome.version.Browser}`)
    client = await openPage(chrome)

    console.log(`[visual] A: ${urls.a.label} ${urls.a.url}`)
    const a = await navigate(client, urls.a.url, options.scenario, options.wait)
    const aPath = resolve(shotsDir, `${suffix}-${urls.a.label}.png`)
    writeFileSync(aPath, Buffer.from(a.screenshot, 'base64'))

    console.log(`[visual] B: ${urls.b.label} ${urls.b.url}`)
    const b = await navigate(client, urls.b.url, options.scenario, options.wait)
    const bPath = resolve(shotsDir, `${suffix}-${urls.b.label}.png`)
    writeFileSync(bPath, Buffer.from(b.screenshot, 'base64'))

    const diff = await pixelDiff(client, a.screenshot, b.screenshot)
    const report = {
      schema: 'snap3d.visual-check',
      version: 1,
      generatedAt: new Date().toISOString(),
      scenario: options.scenario,
      nodes: options.scenario === 'lod' ? null : options.nodes,
      viewport: { width: 1280, height: 800, devicePixelRatio: 1 },
      captures: {
        a: { label: urls.a.label, url: urls.a.url, path: aPath },
        b: { label: urls.b.label, url: urls.b.url, path: bPath },
      },
      diff,
      lod: options.scenario === 'lod' ? { a: a.lod, b: b.lod } : null,
      method:
        options.scenario === 'lod'
          ? '同一固定相机距离下，全精度与预览档各加载一次；按 canvas 截图逐像素比较，差异只来自几何细分。'
          : '同一 fixture、固定相机（autorotate=0）；raw 走 PerfMesh，optimized 走 OptimizedMeshLayer；按 canvas 截图逐像素比较。',
    }
    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')

    console.log(
      `[visual] 平均每通道差 ${diff.meanAbsDiffPerChannel.toFixed(4)} · ` +
        `最大通道和 ${diff.maxChannelSum} · 变化像素 ${(diff.changedRatio * 100).toFixed(3)}%`,
    )
    if (report.lod) {
      for (const item of [report.lod.a, report.lod.b]) {
        if (!item) continue
        console.log(
          `[visual] LOD ${item.preview ? 'preview' : 'full'} · ` +
            `triangles ${item.triangles} · vertices ${item.vertices}`,
        )
      }
    }
    console.log(`[visual] 截图 ${aPath} / ${bPath}`)
    console.log(`[visual] 已写入 ${outPath}`)
  } finally {
    try {
      client?.close()
    } catch {
      // ignore
    }
    if (chrome && !options.keepOpen) await chrome.close()
    if (chrome && options.keepOpen) console.log(`[visual] --keep-open：Chrome 端口 ${chrome.port}`)
  }
}

main().catch((error) => {
  console.error('[visual] 失败：', error)
  process.exitCode = 1
})
