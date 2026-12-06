#!/usr/bin/env node
/**
 * V2.1.0 性能基线采集（D13.1）
 *
 * 设计：
 * - 不引入 puppeteer：直接用 Node 24 内置 WebSocket 走 Chrome DevTools Protocol；
 * - 复用本机 Chrome（真实 GPU），headless=new + CDP Emulation 固定 1280×800 / DPR 1；
 * - 每个规模先做一次丢弃的预热导航，再跑 N 次重复，取中位数并给出极差偏差；
 * - 只依赖 apps/web 的 /perf 页面，不读写数据库。
 *
 * 用法（仓库根目录）：
 *   node apps/web/scripts/perf/run.mjs
 *   node apps/web/scripts/perf/run.mjs --nodes=50,200,500 --reps=3 --duration=10 --warmup=2
 *   node apps/web/scripts/perf/run.mjs --out=docs/perf/baseline-v2.0.json
 *   node apps/web/scripts/perf/run.mjs --render=optimized --geometry=shared --out=docs/perf/instancing.json
 *
 * 环境变量：
 *   CHROME_PATH   Chrome 可执行文件路径（默认 macOS 安装路径）
 *   PERF_BASE_URL 复用已启动的 Web 服务（默认 http://localhost:3002）
 */

import { spawn } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '../../../..')

const DEFAULT_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

/* ------------------------------------------------------------------ args */

function parseArgs(argv) {
  const options = {
    nodes: [50, 200, 500],
    reps: 3,
    duration: 10,
    warmup: 2,
    out: 'docs/perf/baseline-v2.0.json',
    hdri: null,
    label: null,
    render: 'raw',
    geometry: 'shared',
    autoRotate: 1,
    baseUrl: process.env.PERF_BASE_URL ?? 'http://localhost:3002',
    chrome: process.env.CHROME_PATH ?? DEFAULT_CHROME,
    keepOpen: false,
  }

  for (const raw of argv) {
    if (!raw.startsWith('--')) continue
    const [key, value] = raw.slice(2).split('=')
    switch (key) {
      case 'nodes':
        options.nodes = value
          .split(',')
          .map((item) => Number.parseInt(item, 10))
          .filter((item) => Number.isFinite(item) && item > 0)
        if (options.nodes.length === 0) throw new Error('--nodes 至少需要一个正整数')
        break
      case 'reps':
        options.reps = Math.max(1, Number.parseInt(value ?? '3', 10))
        break
      case 'duration':
        options.duration = Math.max(3, Number.parseInt(value ?? '10', 10))
        break
      case 'warmup':
        options.warmup = Math.max(0, Number.parseInt(value ?? '2', 10))
        break
      case 'out':
        options.out = value
        break
      case 'label':
        options.label = value || null
        break
      case 'render':
        if (value !== 'raw' && value !== 'optimized') {
          throw new Error('--render 只支持 raw 或 optimized')
        }
        options.render = value
        break
      case 'geometry':
        if (value !== 'shared' && value !== 'unique') {
          throw new Error('--geometry 只支持 shared 或 unique')
        }
        options.geometry = value
        break
      case 'autorotate':
        if (value === undefined || value === '1' || value === 'true') options.autoRotate = 1
        else if (value === '0' || value === 'false') options.autoRotate = 0
        else throw new Error('--autorotate 只支持 0 或 1')
        break
      case 'hdri':
        if (!value || !/^[a-z0-9-]+$/.test(value)) {
          throw new Error('--hdri 需要白名单键，例如 studio/outdoor/neutral')
        }
        options.hdri = value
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

  return options
}

/* ------------------------------------------------------------------ utils */

const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

async function waitFor(check, { timeoutMs, intervalMs = 250, label }) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try {
      const value = await check()
      if (value) return value
    } catch {
      // 忽略连接类错误，继续等待
    }
    if (Date.now() > deadline) throw new Error(`等待超时：${label}`)
    await sleep(intervalMs)
  }
}

async function fetchJson(url, init) {
  const response = await fetch(url, init)
  if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`)
  return response.json()
}

function run(command, args) {
  const child = spawn(command, args, { cwd: REPO_ROOT, stdio: 'pipe' })
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk.toString()))
  child.stderr.on('data', (chunk) => (output += chunk.toString()))
  return new Promise((resolvePromise, reject) => {
    child.on('error', reject)
    child.on('exit', (code) => resolvePromise({ code, output }))
  })
}

/* ------------------------------------------------------------------ chrome */

async function launchChrome(executable) {
  const userDataDir = mkdtempSync(join(tmpdir(), 'snap3d-perf-chrome-'))
  const port = 9333 + Math.floor(Math.random() * 500)
  const args = [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    '--no-sandbox',
    '--disable-dev-shm-usage',
    // CI runner 没有真实 GPU；新版 Chrome 需显式允许 SwiftShader 软件 WebGL。
    ...(process.env.CI
      ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
      : []),
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-extensions',
    '--disable-sync',
    '--metrics-recording-only',
    '--mute-audio',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    '--disable-background-timer-throttling',
    '--window-size=1280,800',
    '--force-device-scale-factor=1',
    'about:blank',
  ]

  const child = spawn(executable, args, { stdio: 'ignore' })
  const childExit = new Promise((resolvePromise) => child.on('exit', resolvePromise))

  const version = await waitFor(() => fetchJson(`http://127.0.0.1:${port}/json/version`), {
    timeoutMs: 30_000,
    label: 'Chrome DevTools 端口',
  })

  async function close() {
    try {
      const targets = await fetchJson(`http://127.0.0.1:${port}/json/list`)
      const page = targets.find((target) => target.type === 'page')
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl)
        await new Promise((resolvePromise) =>
          ws.addEventListener('open', resolvePromise, { once: true }),
        )
        ws.send(JSON.stringify({ id: 1, method: 'Browser.close' }))
        await sleep(300)
        ws.close()
      }
    } catch {
      // 忽略关闭失败，交给 kill 兜底
    }
    child.kill('SIGTERM')
    await Promise.race([childExit, sleep(3000)])
    rmSync(userDataDir, { recursive: true, force: true })
  }

  return { port, version, close, child }
}

/* ------------------------------------------------------------------ cdp */

class CdpClient {
  constructor(webSocketUrl) {
    this.nextId = 1
    this.pending = new Map()
    this.listeners = new Map()
    this.socket = new WebSocket(webSocketUrl)
    this.ready = new Promise((resolvePromise, reject) => {
      this.socket.addEventListener('open', resolvePromise, { once: true })
      this.socket.addEventListener('error', reject, { once: true })
    })
    this.socket.addEventListener('message', (event) => {
      void this.handleMessage(event.data)
    })
  }

  async handleMessage(data) {
    const text = typeof data === 'string' ? data : await data.text()
    const message = JSON.parse(text)
    if (typeof message.id === 'number') {
      const pending = this.pending.get(message.id)
      if (!pending) return
      this.pending.delete(message.id)
      if (message.error)
        pending.reject(new Error(`${message.error.message} (${message.error.code})`))
      else pending.resolve(message.result)
      return
    }
    const handlers = this.listeners.get(message.method)
    if (handlers) for (const handler of handlers) handler(message.params)
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++
    const payload = { id, method, params }
    if (sessionId) payload.sessionId = sessionId
    return new Promise((resolvePromise, reject) => {
      this.pending.set(id, { resolve: resolvePromise, reject })
      this.socket.send(JSON.stringify(payload))
    })
  }

  on(method, handler) {
    this.listeners.set(method, [...(this.listeners.get(method) ?? []), handler])
    return () => {
      this.listeners.set(
        method,
        (this.listeners.get(method) ?? []).filter((item) => item !== handler),
      )
    }
  }

  once(method) {
    return new Promise((resolvePromise) => {
      const handler = (params) => {
        this.listeners.set(
          method,
          (this.listeners.get(method) ?? []).filter((item) => item !== handler),
        )
        resolvePromise(params)
      }
      this.listeners.set(method, [...(this.listeners.get(method) ?? []), handler])
    })
  }

  close() {
    this.socket.close()
  }
}

async function openPage(chrome) {
  const targets = await fetchJson(`http://127.0.0.1:${chrome.port}/json/list`)
  const page = targets.find((target) => target.type === 'page')
  if (!page) throw new Error('Chrome 没有可用 page target')

  const client = new CdpClient(page.webSocketDebuggerUrl)
  await client.ready
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  })
  await client.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  await client.send('Network.enable')
  await client.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 0,
    downloadThroughput: -1,
    uploadThroughput: -1,
  })
  return client
}

async function navigateAndMeasure(client, url, timeoutMs) {
  const runtimeErrors = []
  const stopListening = client.on('Runtime.exceptionThrown', (params) => {
    const details = params.exceptionDetails ?? {}
    runtimeErrors.push(details.exception?.description ?? details.text ?? '未知浏览器异常')
  })

  try {
    const loaded = client.once('Page.loadEventFired')
    await client.send('Page.navigate', { url })
    await Promise.race([loaded, sleep(30_000)])

    const result = await waitFor(
      async () => {
        const evaluation = await client.send('Runtime.evaluate', {
          expression:
            'window.__SNAP3D_PERF_DONE__ === true ? JSON.stringify(window.__SNAP3D_PERF_RESULT__) : null',
          returnByValue: true,
        })
        const value = evaluation.result?.value
        return typeof value === 'string' ? JSON.parse(value) : null
      },
      { timeoutMs, intervalMs: 500, label: `采集 ${url}` },
    )

    if (result && result.ok === false) throw new Error(`页面采集失败：${result.error}`)
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const details = runtimeErrors.slice(-3).join('\n')
    throw new Error(`${message}${details ? `\n浏览器异常：\n${details}` : ''}`)
  } finally {
    stopListening()
  }
}

/* ------------------------------------------------------------------ stats */

function median(values) {
  const sorted = [...values].sort((a, b) => a - b)
  if (sorted.length === 0) return null
  const middle = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 0) return (sorted[middle - 1] + sorted[middle]) / 2
  return sorted[middle]
}

function spread(values) {
  const list = values.filter((value) => typeof value === 'number' && Number.isFinite(value))
  if (list.length < 2) return 0
  const center = median(list)
  if (!center) return 0
  return ((Math.max(...list) - Math.min(...list)) / center) * 100
}

const METRIC_READERS = {
  fpsAvg: (rep) => rep.timing.fpsAvg,
  fpsP1Low: (rep) => rep.timing.fpsP1Low,
  frameTimeP50Ms: (rep) => rep.timing.frameTimeP50Ms,
  frameTimeP99Ms: (rep) => rep.timing.frameTimeP99Ms,
  firstFrameMs: (rep) => rep.timing.firstFrameMs,
  drawCalls: (rep) => rep.renderer.calls,
  glbMs: (rep) => rep.exports.glb.ms,
  pngMs: (rep) => rep.exports.png.ms,
}

/** 文档 §9.3 的硬指标；首帧/导出受 JIT 影响更大，只记录不参与硬告警。 */
const CORE_METRICS = new Set([
  'fpsAvg',
  'fpsP1Low',
  'frameTimeP50Ms',
  'frameTimeP99Ms',
  'drawCalls',
])

function aggregate(reps) {
  const aggregateMetrics = {}
  const deviationPercent = {}
  for (const [name, read] of Object.entries(METRIC_READERS)) {
    const values = reps.map(read)
    aggregateMetrics[name] = median(values)
    deviationPercent[name] = spread(values)
  }
  return {
    median: aggregateMetrics,
    deviationPercent,
    maxDeviationPercent: Math.max(...Object.values(deviationPercent)),
  }
}

/* ------------------------------------------------------------------ main */

async function ensureServer(baseUrl) {
  try {
    const response = await fetch(baseUrl, { signal: AbortSignal.timeout(2000) })
    if (response.ok) {
      console.log(`[perf] 复用已启动的服务 ${baseUrl}`)
      return { reused: true, stop: async () => {} }
    }
  } catch {
    // 未启动，继续自启
  }

  console.log('[perf] 启动 Next dev（首次请求会编译路由，会先做一次丢弃预热）')
  const child = spawn('pnpm', ['--filter', '@snap3d/web', 'dev'], {
    cwd: REPO_ROOT,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const log = []
  const onData = (chunk) => {
    const text = chunk.toString()
    log.push(text)
    if (log.length > 80) log.shift()
  }
  child.stdout.on('data', onData)
  child.stderr.on('data', onData)

  let exited = false
  child.on('exit', () => {
    exited = true
  })

  const deadline = Date.now() + 180_000
  for (;;) {
    if (exited) throw new Error(`dev 进程提前退出：\n${log.join('')}`)
    try {
      const response = await fetch(baseUrl, { signal: AbortSignal.timeout(2000) })
      if (response.ok) break
    } catch {
      // 还没起来
    }
    if (Date.now() > deadline) throw new Error('等待超时：Next dev 可用')
    await sleep(1000)
  }

  const stop = async () => {
    try {
      process.kill(-child.pid, 'SIGTERM')
    } catch {
      child.kill('SIGTERM')
    }
    await Promise.race([
      new Promise((resolvePromise) => child.on('exit', resolvePromise)),
      sleep(5000),
    ])
    try {
      process.kill(-child.pid, 'SIGKILL')
    } catch {
      // 已退出
    }
  }

  return { reused: false, stop }
}

function collectEnvironment(chromeVersion) {
  const cpus = os.cpus()
  return {
    os: `${os.platform()} ${os.release()}`,
    arch: os.arch(),
    cpu: cpus[0]?.model?.trim() ?? 'unknown',
    cpuCount: cpus.length,
    totalMemoryBytes: os.totalmem(),
    node: process.version,
    chrome: chromeVersion,
  }
}

async function gitInfo() {
  const [head, status] = await Promise.all([
    run('git', ['rev-parse', '--short', 'HEAD']),
    run('git', ['status', '--porcelain']),
  ])
  return {
    commit: head.code === 0 ? head.output.trim() : null,
    dirty: status.code === 0 ? status.output.trim().length > 0 : null,
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const outPath = resolve(REPO_ROOT, options.out)
  const baseUrl = options.baseUrl.replace(/\/+$/, '')

  const server = await ensureServer(baseUrl)

  let chrome = null
  let client = null
  const cleanup = async () => {
    try {
      client?.close()
    } catch {
      // ignore
    }
    if (chrome && !options.keepOpen) await chrome.close()
    if (chrome && options.keepOpen) {
      console.log(`[perf] --keep-open：Chrome 仍在运行（端口 ${chrome.port}）`)
    }
    await server.stop()
  }

  process.on('SIGINT', () => {
    void cleanup().finally(() => process.exit(130))
  })

  try {
    chrome = await launchChrome(options.chrome)
    console.log(`[perf] Chrome ${chrome.version.Browser} · ${chrome.version['User-Agent']}`)
    client = await openPage(chrome)

    const results = []
    for (const nodes of options.nodes) {
      const url =
        `${baseUrl}/perf?nodes=${nodes}` +
        `&duration=${options.duration}&warmup=${options.warmup}` +
        `&render=${options.render}&geometry=${options.geometry}` +
        `&autorotate=${options.autoRotate}` +
        (options.hdri ? `&hdri=${options.hdri}` : '')

      console.log(
        `[perf] ${nodes} nodes · ${options.render}/${options.geometry}` +
          `${options.hdri ? ` · HDRI ${options.hdri}` : ''} · 预热导航（丢弃）`,
      )
      await navigateAndMeasure(client, url, 180_000)

      const reps = []
      for (let rep = 1; rep <= options.reps; rep += 1) {
        console.log(`[perf] ${nodes} nodes · 第 ${rep}/${options.reps} 次`)
        const result = await navigateAndMeasure(
          client,
          url,
          (options.duration + options.warmup) * 1000 + 180_000,
        )
        reps.push(result)
      }

      const summary = aggregate(reps)
      results.push({
        requestedNodes: nodes,
        fixture: reps[0].fixture,
        aggregate: summary.median,
        deviationPercent: summary.deviationPercent,
        maxDeviationPercent: summary.maxDeviationPercent,
        reps,
      })

      console.log(
        `[perf] ${nodes} nodes：avg ${summary.median.fpsAvg.toFixed(1)} FPS · ` +
          `1% low ${summary.median.fpsP1Low.toFixed(1)} FPS · ` +
          `P50 ${summary.median.frameTimeP50Ms.toFixed(1)} ms · ` +
          `P99 ${summary.median.frameTimeP99Ms.toFixed(1)} ms · ` +
          `draw calls ${summary.median.drawCalls} · ` +
          `first frame ${summary.median.firstFrameMs.toFixed(0)} ms · ` +
          `GLB ${summary.median.glbMs.toFixed(0)} ms · PNG ${summary.median.pngMs.toFixed(0)} ms · ` +
          `最大偏差 ${summary.maxDeviationPercent.toFixed(1)}%`,
      )
      const unstable = Object.entries(summary.deviationPercent)
        .filter(([name, value]) => CORE_METRICS.has(name) && value > 10)
        .map(([name, value]) => `${name} ${value.toFixed(1)}%`)
      if (unstable.length > 0) {
        console.warn(
          `[perf] 警告：核心指标重复偏差超过 10%（${unstable.join(', ')}），请检查机器负载。`,
        )
      }
    }

    const first = results[0]?.reps[0]
    const report = {
      schema: 'snap3d.perf-baseline',
      version: 1,
      label:
        options.label ??
        (options.hdri ? `D10.8 IBL (${options.hdri})` : 'V2.0 baseline (V2.1.0 T0.3)'),
      sceneVersion: first?.fixture?.schemaVersion ?? null,
      hdri: options.hdri,
      renderMode: options.render,
      geometryMode: options.geometry,
      autoRotate: options.autoRotate === 1,
      generatedAt: new Date().toISOString(),
      method: {
        tool: 'apps/web/scripts/perf/run.mjs (raw CDP, no puppeteer)',
        page:
          '/perf（确定性的球体网格阵列 fixture，共享单材质，单方向光投影' +
          (options.hdri ? `；额外启用 HDRI ${options.hdri} 环境反射` : '；未启用 HDRI') +
          `；render=${options.render}，geometry=${options.geometry}，autoRotate=${options.autoRotate}` +
          '）',
        viewport: { width: 1280, height: 800, devicePixelRatio: 1 },
        durationSeconds: options.duration,
        warmupSeconds: options.warmup,
        repetitions: options.reps,
        aggregation: '每个指标取重复中位数；deviationPercent = (max - min) / median',
        export: 'GLB 走 exportSceneToGlb（含灯光/相机）；PNG 走离屏 1920×1080 渲染一帧后编码',
        note: 'headless=new 仍按 ~60 Hz 垂直同步出帧，fpsAvg 封顶约 60；1% low = 1 / p99 帧时间。',
      },
      targets: {
        source: 'docs/snap3d-V2.1.html §9.3',
        editorOrbitFpsAvg200: 50,
        editorOrbitFpsP1Low200: 30,
        shareOrbitFpsAvg500: 30,
        shareFirstFrameMs10Mb: 2500,
        shareFirstFrameMs50Mb: 6000,
        glbExportMs200: 8000,
        glbExportMs500: 20000,
        pngExportMs1080p: 1500,
        postProcessingFpsAvg200: 45,
        importMs100k: 3000,
        importMs150k: 5000,
        memoryMb500: 300,
      },
      environment: {
        ...collectEnvironment(chrome.version.Browser),
        renderer: first?.renderer?.rendererName ?? null,
        vendor: first?.renderer?.vendorName ?? null,
        git: await gitInfo(),
      },
      results,
    }

    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
    console.log(`[perf] 已写入 ${outPath}`)
  } finally {
    if (!options.keepOpen) await cleanup()
    else await server.stop().catch(() => {})
  }
}

main().catch((error) => {
  console.error('[perf] 失败：', error)
  process.exitCode = 1
})
