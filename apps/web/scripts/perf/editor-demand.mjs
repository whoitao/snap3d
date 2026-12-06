#!/usr/bin/env node
/**
 * D13.6 编辑器按需渲染实测（测试脚本，不改产品行为）。
 *
 * 采集三段证据：
 * 1. 空闲 30s：页面主线程 TaskDuration/ScriptDuration 增量、rAF 回调数、WebGL draw calls；
 * 2. 交互 5s：CDP 注入左键拖动 OrbitControls，统计 rAF 帧数与 draw calls；
 * 3. 阻尼结束后：再空转 2s，比较两次 canvas 截图（应完全一致，无残留半帧）。
 *
 * 用法（仓库根目录，先启动 Web 3002 与 API 3001）：
 *   node apps/web/scripts/perf/editor-demand.mjs
 *   node apps/web/scripts/perf/editor-demand.mjs --idle=30 --interaction=5 \
 *     --out=docs/perf/v2.1.4-editor-demand.json
 */

import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import os from 'node:os'

import {
  canvasRect,
  evaluate,
  launchChrome,
  metricDelta,
  metricMap,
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
    idle: 30,
    interaction: 5,
    out: 'docs/perf/v2.1.4-editor-demand.json',
    baseUrl: process.env.PERF_BASE_URL ?? 'http://localhost:3002',
    chrome: process.env.CHROME_PATH ?? DEFAULT_CHROME,
    keepOpen: false,
  }
  for (const raw of argv) {
    if (!raw.startsWith('--')) continue
    const [key, value] = raw.slice(2).split('=')
    switch (key) {
      case 'idle':
        options.idle = Math.max(5, Number.parseInt(value ?? '30', 10))
        break
      case 'interaction':
        options.interaction = Math.max(2, Number.parseInt(value ?? '5', 10))
        break
      case 'out':
        options.out = value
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

const PROBE_SCRIPT = `(() => {
  if (window.__SNAP3D_DEMAND_PROBE__) return;
  const probe = { raf: 0, draws: 0, startedAt: performance.now() };
  window.__SNAP3D_DEMAND_PROBE__ = probe;
  const originalRaf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    originalRaf((time) => {
      probe.raf += 1;
      return callback(time);
    });
  for (const name of ['WebGLRenderingContext', 'WebGL2RenderingContext']) {
    const constructor = window[name];
    if (!constructor) continue;
    const proto = constructor.prototype;
    for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
      const original = proto[method];
      if (typeof original !== 'function') continue;
      proto[method] = function (...args) {
        probe.draws += 1;
        return original.apply(this, args);
      };
    }
  }
})();`

function readProbe(client) {
  return evaluate(
    client,
    '(() => { const probe = window.__SNAP3D_DEMAND_PROBE__; return probe ? { raf: probe.raf, draws: probe.draws } : null })()',
  )
}

function resetProbe(client) {
  return evaluate(
    client,
    '(() => { const probe = window.__SNAP3D_DEMAND_PROBE__; if (probe) { probe.raf = 0; probe.draws = 0; probe.startedAt = performance.now() } return Boolean(probe) })()',
  )
}

async function dispatchDrag(client, rect, durationMs) {
  const startX = rect.x + rect.width * 0.5
  const startY = rect.y + rect.height * 0.5
  const distance = Math.min(160, rect.width * 0.25)
  const steps = Math.max(12, Math.round((durationMs / 1000) * 60))
  const delay = Math.round(durationMs / steps)

  await client.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: startX,
    y: startY,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  })
  for (let step = 1; step <= steps; step += 1) {
    await client.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: startX + (distance * step) / steps,
      y: startY + Math.sin((step / steps) * Math.PI) * 24,
      button: 'left',
      buttons: 1,
    })
    await sleep(delay)
  }
  await client.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: startX + distance,
    y: startY,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  })
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const outPath = resolve(REPO_ROOT, options.out)
  const baseUrl = options.baseUrl.replace(/\/+$/, '')
  const url = `${baseUrl}/editor/new?type=generic`

  let chrome = null
  let client = null
  try {
    chrome = await launchChrome(options.chrome)
    console.log(`[demand] Chrome ${chrome.version.Browser}`)
    client = await openPage(chrome, { initScript: PROBE_SCRIPT })

    const loaded = client.once('Page.loadEventFired')
    await client.send('Page.navigate', { url })
    await Promise.race([loaded, sleep(30_000)])
    await waitFor(
      async () => {
        const ready = await evaluate(
          client,
          `(() => {
            const canvas = document.querySelector('canvas');
            return Boolean(canvas && canvas.width > 0 && canvas.height > 0);
          })()`,
        )
        return ready === true
      },
      { timeoutMs: 60_000, intervalMs: 500, label: '编辑器 canvas' },
    )
    await sleep(2500)
    await evaluate(client, 'document.fonts?.ready?.then(() => true) ?? true', true)

    const rect = await canvasRect(client)
    if (!rect) throw new Error('找不到编辑器 canvas 尺寸')
    const probeAvailable = await resetProbe(client)
    if (!probeAvailable) throw new Error('页面探针未注入')

    // 1) 空闲 30s
    const idleBefore = metricMap(await client.send('Performance.getMetrics'))
    await resetProbe(client)
    const idleStartedAt = Date.now()
    await sleep(options.idle * 1000)
    const idleAfter = metricMap(await client.send('Performance.getMetrics'))
    const idleElapsedMs = Date.now() - idleStartedAt
    const idleProbe = await readProbe(client)

    // 2) 交互 5s
    await resetProbe(client)
    const interactionBefore = metricMap(await client.send('Performance.getMetrics'))
    const interactionStartedAt = Date.now()
    await dispatchDrag(client, rect, options.interaction * 1000)
    const interactionAfter = metricMap(await client.send('Performance.getMetrics'))
    const interactionElapsedMs = Date.now() - interactionStartedAt
    const interactionProbe = await readProbe(client)

    // 3) 阻尼结束后：先等 3s，再空转 2s；两次 canvas 截图应一致
    await sleep(3000)
    await resetProbe(client)
    await sleep(2000)
    const settledProbe = await readProbe(client)
    const shotA = await screenshotCanvas(client, rect)
    await sleep(1000)
    const shotB = await screenshotCanvas(client, rect)
    const diff = await pixelDiff(client, shotA, shotB)

    const idleTaskMs = metricDelta(idleBefore, idleAfter, 'TaskDuration') * 1000
    const idleScriptMs = metricDelta(idleBefore, idleAfter, 'ScriptDuration') * 1000
    const interactionTaskMs =
      metricDelta(interactionBefore, interactionAfter, 'TaskDuration') * 1000
    const interactionScriptMs =
      metricDelta(interactionBefore, interactionAfter, 'ScriptDuration') * 1000

    const report = {
      schema: 'snap3d.editor-demand',
      version: 1,
      generatedAt: new Date().toISOString(),
      url,
      idleSeconds: options.idle,
      interactionSeconds: options.interaction,
      environment: {
        os: `${os.platform()} ${os.release()}`,
        arch: os.arch(),
        cpu: os.cpus()[0]?.model?.trim() ?? 'unknown',
        node: process.version,
        chrome: chrome.version.Browser,
        userAgent: await evaluate(client, 'navigator.userAgent'),
        hardwareConcurrency: await evaluate(client, 'navigator.hardwareConcurrency'),
      },
      idle: {
        elapsedMs: idleElapsedMs,
        rafCallbacks: idleProbe.raf,
        drawCalls: idleProbe.draws,
        rafCallbacksPerSecond: (idleProbe.raf / idleElapsedMs) * 1000,
        taskDurationMs: idleTaskMs,
        scriptDurationMs: idleScriptMs,
        cpuPercent: (idleTaskMs / idleElapsedMs) * 100,
      },
      interaction: {
        elapsedMs: interactionElapsedMs,
        rafCallbacks: interactionProbe.raf,
        drawCalls: interactionProbe.draws,
        fps: (interactionProbe.raf / interactionElapsedMs) * 1000,
        drawCallsPerFrame:
          interactionProbe.raf > 0 ? interactionProbe.draws / interactionProbe.raf : 0,
        taskDurationMs: interactionTaskMs,
        scriptDurationMs: interactionScriptMs,
        cpuPercent: (interactionTaskMs / interactionElapsedMs) * 100,
      },
      settled: {
        rafCallbacks: settledProbe.raf,
        drawCalls: settledProbe.draws,
        screenshotAHash: createHash('sha256').update(shotA).digest('hex'),
        screenshotBHash: createHash('sha256').update(shotB).digest('hex'),
        screenshotsIdentical: shotA === shotB,
        pixelDiff: diff,
      },
      method: {
        page: '/editor/new?type=generic（免登录模板编辑器，frameloop="demand"）',
        probe:
          'Page.addScriptToEvaluateOnNewDocument 包装 requestAnimationFrame 与 WebGL draw*，统计页面内实际渲染回调与 draw calls',
        cpu: 'CDP Performance.getMetrics 的 TaskDuration / ScriptDuration 增量；cpuPercent = TaskDuration / elapsed',
        screenshot:
          'Page.captureScreenshot 按 canvas 包围盒裁剪；阻尼结束空转 2s 后间隔 1s 取两张，逐像素比较',
      },
    }

    mkdirSync(dirname(outPath), { recursive: true })
    writeFileSync(outPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
    console.log(
      `[demand] 空闲 ${options.idle}s：rAF ${report.idle.rafCallbacks} · ` +
        `draw ${report.idle.drawCalls} · CPU ${report.idle.cpuPercent.toFixed(2)}%`,
    )
    console.log(
      `[demand] 交互 ${options.interaction}s：${report.interaction.fps.toFixed(1)} FPS · ` +
        `draw/frame ${report.interaction.drawCallsPerFrame.toFixed(2)} · ` +
        `CPU ${report.interaction.cpuPercent.toFixed(1)}%`,
    )
    console.log(
      `[demand] 阻尼后空转 2s：rAF ${report.settled.rafCallbacks} · draw ${report.settled.drawCalls} · ` +
        `截图一致 ${report.settled.screenshotsIdentical}（changed ${(diff.changedRatio * 100).toFixed(3)}%）`,
    )
    console.log(`[demand] 已写入 ${outPath}`)
  } finally {
    try {
      client?.close()
    } catch {
      // ignore
    }
    if (chrome && !options.keepOpen) await chrome.close()
    if (chrome && options.keepOpen) console.log(`[demand] --keep-open：Chrome 端口 ${chrome.port}`)
  }
}

main().catch((error) => {
  console.error('[demand] 失败：', error)
  process.exitCode = 1
})
