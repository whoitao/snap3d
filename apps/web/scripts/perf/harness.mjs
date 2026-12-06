/**
 * 性能/按需渲染测量脚本共用的小型 CDP harness。
 * 只被 apps/web/scripts/perf/*.mjs 使用，不进入产品构建。
 */

import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'

export const sleep = (ms) => new Promise((resolvePromise) => setTimeout(resolvePromise, ms))

export async function fetchJson(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status} ${url}`)
  return response.json()
}

export async function waitFor(check, { timeoutMs, intervalMs = 250, label }) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    try {
      const value = await check()
      if (value) return value
    } catch {
      // 页面导航期间连接可能短暂不可用
    }
    if (Date.now() > deadline) throw new Error(`等待超时：${label}`)
    await sleep(intervalMs)
  }
}

export async function launchChrome(executable) {
  const userDataDir = mkdtempSync(resolve(tmpdir(), 'snap3d-measure-chrome-'))
  const port = 9833 + Math.floor(Math.random() * 500)
  const child = spawn(
    executable,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${userDataDir}`,
      '--no-sandbox',
      '--disable-dev-shm-usage',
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
    ],
    { stdio: 'ignore' },
  )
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
      // 交给 kill 兜底
    }
    child.kill('SIGTERM')
    await Promise.race([childExit, sleep(3000)])
    rmSync(userDataDir, { recursive: true, force: true })
  }

  return { port, version, close }
}

export class CdpClient {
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
      if (message.error) {
        pending.reject(new Error(`${message.error.message} (${message.error.code})`))
      } else {
        pending.resolve(message.result)
      }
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

export async function openPage(chrome, { initScript = null } = {}) {
  const targets = await fetchJson(`http://127.0.0.1:${chrome.port}/json/list`)
  const page = targets.find((target) => target.type === 'page')
  if (!page) throw new Error('Chrome 没有可用 page target')

  const client = new CdpClient(page.webSocketDebuggerUrl)
  await client.ready
  await client.send('Page.enable')
  await client.send('Runtime.enable')
  await client.send('Performance.enable')
  await client.send('Network.enable')
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1280,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  })
  if (initScript) {
    await client.send('Page.addScriptToEvaluateOnNewDocument', { source: initScript })
  }
  return client
}

export async function evaluate(client, expression, awaitPromise = false) {
  const result = await client.send('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
  })
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.text ?? 'Runtime.evaluate 失败')
  }
  return result.result?.value
}

export function metricMap(result) {
  const map = {}
  for (const metric of result.metrics ?? []) map[metric.name] = metric.value
  return map
}

export function metricDelta(before, after, name) {
  return (after[name] ?? 0) - (before[name] ?? 0)
}

export async function canvasRect(client) {
  return evaluate(
    client,
    `(() => {
      const canvas = document.querySelector('canvas');
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    })()`,
  )
}

export async function screenshotCanvas(client, rect) {
  const result = await client.send('Page.captureScreenshot', {
    format: 'png',
    fromSurface: true,
    clip: { x: rect.x, y: rect.y, width: rect.width, height: rect.height, scale: 1 },
  })
  return result.data
}

/** 在页面里解码两张 PNG，逐像素统计差异（不依赖 sharp/pngjs）。 */
export async function pixelDiff(client, left, right) {
  return evaluate(
    client,
    `(async () => {
      const load = (base64) => new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = 'data:image/png;base64,' + base64;
      });
      const [a, b] = await Promise.all([load(${JSON.stringify(left)}), load(${JSON.stringify(right)})]);
      const width = Math.min(a.width, b.width);
      const height = Math.min(a.height, b.height);
      const canvasA = new OffscreenCanvas(width, height);
      const canvasB = new OffscreenCanvas(width, height);
      const contextA = canvasA.getContext('2d');
      const contextB = canvasB.getContext('2d');
      contextA.drawImage(a, 0, 0);
      contextB.drawImage(b, 0, 0);
      const dataA = contextA.getImageData(0, 0, width, height).data;
      const dataB = contextB.getImageData(0, 0, width, height).data;
      let sum = 0;
      let max = 0;
      let changed = 0;
      for (let index = 0; index < dataA.length; index += 4) {
        const delta = Math.abs(dataA[index] - dataB[index]) +
          Math.abs(dataA[index + 1] - dataB[index + 1]) +
          Math.abs(dataA[index + 2] - dataB[index + 2]);
        sum += delta;
        if (delta > max) max = delta;
        if (delta > 9) changed += 1;
      }
      const pixels = width * height;
      return {
        width,
        height,
        meanAbsDiffPerChannel: sum / (pixels * 3),
        maxChannelSum: max,
        changedPixels: changed,
        changedRatio: pixels > 0 ? changed / pixels : 0,
      };
    })()`,
    true,
  )
}
