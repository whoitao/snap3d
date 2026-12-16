/**
 * 生成教育教学封面 / 模板缩略图 / 素材缩略图（纯自绘 PNG，无第三方素材）。
 *
 * 用法：pnpm --filter @snap3d/db exec tsx scripts/generate-education-images.ts
 *
 * 输出到 apps/web/public/content/education/，与 seed 里的 URL 一一对应。
 * 图案只做色块与几何符号，不含文字（Web 端不引入位图字体），可自由再生成。
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const HERE = dirname(fileURLToPath(import.meta.url))
const OUTPUT_DIR = join(HERE, '../../../apps/web/public/content/education')

type Rgb = [number, number, number]
type Rgba = [number, number, number, number]

interface Canvas {
  width: number
  height: number
  data: Uint8Array
}

function createCanvas(width: number, height: number): Canvas {
  return { width, height, data: new Uint8Array(width * height * 4) }
}

function blendPixel(canvas: Canvas, x: number, y: number, color: Rgba): void {
  if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return
  const index = (y * canvas.width + x) * 4
  const alpha = color[3] / 255
  const data = canvas.data
  data[index] = Math.round(color[0] * alpha + data[index]! * (1 - alpha))
  data[index + 1] = Math.round(color[1] * alpha + data[index + 1]! * (1 - alpha))
  data[index + 2] = Math.round(color[2] * alpha + data[index + 2]! * (1 - alpha))
  data[index + 3] = Math.min(255, Math.round(color[3] + data[index + 3]! * (1 - alpha)))
}

function fillBackground(canvas: Canvas, top: Rgb, bottom: Rgb): void {
  for (let y = 0; y < canvas.height; y += 1) {
    const t = y / Math.max(1, canvas.height - 1)
    const color: Rgba = [
      Math.round(top[0] + (bottom[0] - top[0]) * t),
      Math.round(top[1] + (bottom[1] - top[1]) * t),
      Math.round(top[2] + (bottom[2] - top[2]) * t),
      255,
    ]
    for (let x = 0; x < canvas.width; x += 1) blendPixel(canvas, x, y, color)
  }
}

function fillCircle(canvas: Canvas, cx: number, cy: number, radius: number, color: Rgba): void {
  const minY = Math.max(0, Math.floor(cy - radius))
  const maxY = Math.min(canvas.height - 1, Math.ceil(cy + radius))
  for (let y = minY; y <= maxY; y += 1) {
    const dy = y + 0.5 - cy
    const half = Math.sqrt(Math.max(0, radius * radius - dy * dy))
    const minX = Math.max(0, Math.floor(cx - half))
    const maxX = Math.min(canvas.width - 1, Math.ceil(cx + half))
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x + 0.5 - cx
      const distance = Math.hypot(dx, dy)
      if (distance > radius + 0.5) continue
      const coverage = distance <= radius - 0.5 ? 1 : radius + 0.5 - distance
      blendPixel(canvas, x, y, [color[0], color[1], color[2], Math.round(color[3] * coverage)])
    }
  }
}

function strokeCircle(
  canvas: Canvas,
  cx: number,
  cy: number,
  radius: number,
  thickness: number,
  color: Rgba,
): void {
  const outer = radius + thickness / 2
  const inner = radius - thickness / 2
  const minY = Math.max(0, Math.floor(cy - outer))
  const maxY = Math.min(canvas.height - 1, Math.ceil(cy + outer))
  for (let y = minY; y <= maxY; y += 1) {
    for (
      let x = Math.max(0, Math.floor(cx - outer));
      x <= Math.min(canvas.width - 1, Math.ceil(cx + outer));
      x += 1
    ) {
      const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy)
      if (distance < inner || distance > outer) continue
      const coverage = Math.min(1, Math.min(distance - inner, outer - distance))
      blendPixel(canvas, x, y, [color[0], color[1], color[2], Math.round(color[3] * coverage)])
    }
  }
}

function strokeLine(
  canvas: Canvas,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  thickness: number,
  color: Rgba,
): void {
  const length = Math.hypot(x2 - x1, y2 - y1)
  const steps = Math.max(1, Math.ceil(length))
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps
    fillCircle(canvas, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, thickness / 2, color)
  }
}

function fillRect(
  canvas: Canvas,
  x: number,
  y: number,
  width: number,
  height: number,
  color: Rgba,
): void {
  for (
    let row = Math.max(0, Math.floor(y));
    row < Math.min(canvas.height, Math.ceil(y + height));
    row += 1
  ) {
    for (
      let col = Math.max(0, Math.floor(x));
      col < Math.min(canvas.width, Math.ceil(x + width));
      col += 1
    ) {
      blendPixel(canvas, col, row, color)
    }
  }
}

function encodePng(canvas: Canvas): Buffer {
  const raw = Buffer.alloc((canvas.width * 4 + 1) * canvas.height)
  for (let y = 0; y < canvas.height; y += 1) {
    raw[y * (canvas.width * 4 + 1)] = 0
    Buffer.from(canvas.data.buffer, y * canvas.width * 4, canvas.width * 4).copy(
      raw,
      y * (canvas.width * 4 + 1) + 1,
    )
  }

  const header = Buffer.alloc(13)
  header.writeUInt32BE(canvas.width, 0)
  header.writeUInt32BE(canvas.height, 4)
  header[8] = 8
  header[9] = 6
  header[10] = 0
  header[11] = 0
  header[12] = 0

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[index] = value >>> 0
  }
  return table
})()

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(body), 0)
  return Buffer.concat([length, body, crc])
}

// —— 图案 ——

const PALETTE = {
  bgTop: [15, 23, 42] as Rgb,
  bgBottom: [30, 41, 59] as Rgb,
  proton: [226, 87, 76, 255] as Rgba,
  neutron: [154, 165, 177, 255] as Rgba,
  electron: [66, 165, 245, 255] as Rgba,
  orbit: [144, 202, 249, 190] as Rgba,
  battery: [249, 168, 37, 255] as Rgba,
  bulb: [255, 240, 170, 255] as Rgba,
  wire: [184, 115, 51, 255] as Rgba,
  switch: [84, 110, 122, 255] as Rgba,
  earth: [30, 136, 229, 255] as Rgba,
  land: [67, 160, 71, 255] as Rgba,
  axis: [236, 239, 241, 255] as Rgba,
  equator: [239, 83, 80, 255] as Rgba,
  dna: [142, 36, 170, 255] as Rgba,
  baseA: [239, 83, 80, 255] as Rgba,
  baseT: [255, 179, 0, 255] as Rgba,
  baseG: [38, 166, 154, 255] as Rgba,
  baseC: [66, 165, 245, 255] as Rgba,
  point: [229, 57, 53, 255] as Rgba,
  line: [30, 136, 229, 255] as Rgba,
  circle: [67, 160, 71, 255] as Rgba,
}

interface ImageSpec {
  file: string
  width: number
  height: number
  draw: (canvas: Canvas) => void
}

const TEMPLATE_SIZE = { width: 480, height: 300 }
const ASSET_SIZE = { width: 160, height: 160 }

function center(canvas: Canvas): [number, number] {
  return [canvas.width / 2, canvas.height / 2]
}

const specs: ImageSpec[] = [
  {
    file: 'cover-education.png',
    width: 960,
    height: 480,
    draw: (canvas) => {
      fillBackground(canvas, [12, 32, 58], [26, 60, 92])
      const [cx, cy] = center(canvas)
      strokeCircle(canvas, cx, cy, 150, 6, PALETTE.orbit)
      fillCircle(canvas, cx, cy, 54, PALETTE.earth)
      fillCircle(canvas, cx - 28, cy - 24, 26, PALETTE.land)
      fillCircle(canvas, cx + 34, cy + 10, 20, PALETTE.land)
      strokeLine(canvas, cx - 34, cy - 190, cx + 34, cy + 190, 5, PALETTE.axis)
      strokeCircle(canvas, cx, cy, 210, 4, PALETTE.equator)
      fillCircle(canvas, cx + 150, cy - 80, 16, PALETTE.electron)
      fillCircle(canvas, cx - 150, cy + 80, 16, PALETTE.proton)
    },
  },
  {
    file: 'template-earth.png',
    ...TEMPLATE_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      const [cx, cy] = center(canvas)
      strokeLine(canvas, cx - 78, cy - 118, cx + 78, cy + 118, 5, PALETTE.axis)
      fillCircle(canvas, cx, cy, 82, PALETTE.earth)
      fillCircle(canvas, cx - 34, cy - 22, 24, PALETTE.land)
      fillCircle(canvas, cx + 30, cy + 18, 18, PALETTE.land)
      strokeCircle(canvas, cx, cy, 88, 5, PALETTE.equator)
    },
  },
  {
    file: 'template-atom.png',
    ...TEMPLATE_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      const [cx, cy] = center(canvas)
      for (const angle of [0, 60, 120]) {
        const radians = (angle * Math.PI) / 180
        const dx = Math.cos(radians) * 112
        const dy = Math.sin(radians) * 44
        strokeLine(canvas, cx - dx, cy - dy, cx + dx, cy + dy, 4, PALETTE.orbit)
      }
      fillCircle(canvas, cx - 16, cy - 10, 24, PALETTE.proton)
      fillCircle(canvas, cx + 16, cy + 8, 22, PALETTE.neutron)
      fillCircle(canvas, cx + 96, cy + 34, 11, PALETTE.electron)
      fillCircle(canvas, cx - 80, cy - 46, 11, PALETTE.electron)
    },
  },
  {
    file: 'template-apollonius.png',
    ...TEMPLATE_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      const [cx, cy] = center(canvas)
      strokeCircle(canvas, cx + 24, cy, 92, 4, PALETTE.circle)
      fillCircle(canvas, cx - 84, cy, 12, PALETTE.point)
      fillCircle(canvas, cx - 16, cy, 12, PALETTE.point)
      fillCircle(canvas, cx + 116, cy, 8, PALETTE.electron)
      strokeLine(canvas, cx - 84, cy, cx + 116, cy, 3, PALETTE.line)
      strokeLine(canvas, cx - 16, cy, cx + 116, cy, 3, PALETTE.line)
    },
  },
  {
    file: 'template-circuit.png',
    ...TEMPLATE_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      const [cx, cy] = center(canvas)
      fillRect(canvas, cx - 170, cy + 52, 340, 62, [46, 125, 50, 255])
      strokeLine(canvas, cx - 120, cy + 20, cx + 120, cy + 20, 5, PALETTE.wire)
      strokeLine(canvas, cx + 120, cy + 20, cx + 120, cy + 76, 5, PALETTE.wire)
      strokeLine(canvas, cx + 120, cy + 76, cx - 120, cy + 76, 5, PALETTE.wire)
      strokeLine(canvas, cx - 120, cy + 76, cx - 120, cy + 20, 5, PALETTE.wire)
      fillRect(canvas, cx - 150, cy + 4, 60, 32, PALETTE.battery)
      fillCircle(canvas, cx + 60, cy + 20, 30, PALETTE.bulb)
      fillRect(canvas, cx - 30, cy + 60, 74, 14, PALETTE.switch)
    },
  },
  {
    file: 'template-dna.png',
    ...TEMPLATE_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      const [cx, cy] = center(canvas)
      const colors = [PALETTE.baseA, PALETTE.baseT, PALETTE.baseG, PALETTE.baseC]
      for (let level = 0; level < 14; level += 1) {
        const t = level / 13
        const y = cy - 110 + t * 220
        const offset = Math.sin(t * Math.PI * 3) * 62
        fillCircle(canvas, cx + offset, y, 8, PALETTE.dna)
        fillCircle(canvas, cx - offset, y, 8, PALETTE.dna)
        strokeLine(canvas, cx - offset, y, cx + offset, y, 4, colors[level % 4]!)
      }
    },
  },
  {
    file: 'asset-nucleus.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      const [cx, cy] = center(canvas)
      fillCircle(canvas, cx - 16, cy - 10, 26, PALETTE.proton)
      fillCircle(canvas, cx + 18, cy - 6, 24, PALETTE.neutron)
      fillCircle(canvas, cx - 4, cy + 22, 22, PALETTE.proton)
    },
  },
  {
    file: 'asset-shell.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      strokeCircle(canvas, 80, 80, 50, 6, PALETTE.orbit)
    },
  },
  {
    file: 'asset-electron.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      fillCircle(canvas, 80, 80, 30, [66, 165, 245, 80])
      fillCircle(canvas, 80, 80, 18, PALETTE.electron)
    },
  },
  {
    file: 'asset-battery.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      fillRect(canvas, 34, 58, 84, 44, PALETTE.battery)
      fillRect(canvas, 118, 68, 12, 24, PALETTE.switch)
    },
  },
  {
    file: 'asset-bulb.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      fillRect(canvas, 66, 100, 28, 26, PALETTE.switch)
      fillCircle(canvas, 80, 72, 34, [255, 217, 94, 90])
      fillCircle(canvas, 80, 72, 24, PALETTE.bulb)
    },
  },
  {
    file: 'asset-switch.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      fillRect(canvas, 40, 96, 80, 20, PALETTE.switch)
      strokeLine(canvas, 52, 92, 108, 62, 8, PALETTE.wire)
    },
  },
  {
    file: 'asset-wire.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      strokeLine(canvas, 26, 80, 134, 80, 10, PALETTE.wire)
    },
  },
  {
    file: 'asset-globe.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      fillCircle(canvas, 80, 80, 50, PALETTE.earth)
      fillCircle(canvas, 68, 66, 16, PALETTE.land)
      fillCircle(canvas, 96, 96, 14, PALETTE.land)
      strokeCircle(canvas, 80, 80, 50, 3, PALETTE.axis)
    },
  },
  {
    file: 'asset-axis.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      strokeLine(canvas, 56, 130, 104, 30, 6, PALETTE.axis)
    },
  },
  {
    file: 'asset-equator.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      fillCircle(canvas, 80, 80, 46, [30, 136, 229, 90])
      strokeCircle(canvas, 80, 80, 48, 5, PALETTE.equator)
    },
  },
  {
    file: 'asset-point.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      fillCircle(canvas, 80, 80, 16, PALETTE.point)
    },
  },
  {
    file: 'asset-segment.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      strokeLine(canvas, 30, 110, 130, 50, 7, PALETTE.line)
      fillCircle(canvas, 30, 110, 8, PALETTE.point)
      fillCircle(canvas, 130, 50, 8, PALETTE.point)
    },
  },
  {
    file: 'asset-circle.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      strokeCircle(canvas, 80, 80, 46, 7, PALETTE.circle)
      fillCircle(canvas, 80, 80, 6, PALETTE.point)
    },
  },
  {
    file: 'asset-basePair.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      fillRect(canvas, 20, 66, 54, 16, PALETTE.baseA)
      fillRect(canvas, 86, 66, 54, 16, PALETTE.baseT)
      fillCircle(canvas, 14, 74, 9, PALETTE.dna)
      fillCircle(canvas, 146, 74, 9, PALETTE.dna)
    },
  },
  {
    file: 'asset-helixSegment.png',
    ...ASSET_SIZE,
    draw: (canvas) => {
      fillBackground(canvas, PALETTE.bgTop, PALETTE.bgBottom)
      for (let level = 0; level < 9; level += 1) {
        const t = level / 8
        const x = 30 + t * 100
        const offset = Math.sin(t * Math.PI * 3) * 26
        fillCircle(canvas, x, 80 + offset, 7, PALETTE.dna)
        fillCircle(canvas, x, 80 - offset, 7, PALETTE.dna)
        strokeLine(canvas, x, 80 - offset, x, 80 + offset, 3, PALETTE.baseG)
      }
    },
  },
]

function main(): void {
  mkdirSync(OUTPUT_DIR, { recursive: true })
  for (const spec of specs) {
    const canvas = createCanvas(spec.width, spec.height)
    spec.draw(canvas)
    writeFileSync(join(OUTPUT_DIR, spec.file), encodePng(canvas))
  }
  console.log(`[education-images] 已生成 ${specs.length} 张 PNG → ${OUTPUT_DIR}`)
}

main()
