import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { HDRI_PRESETS } from '@snap3d/shared'

import type { PerfGeometryMode } from './fixture'
import { PerfRunner, type PerfRenderMode } from './perf-runner'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Snap3D · 性能基线',
  robots: { index: false, follow: false },
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

function positiveInt(
  value: string | string[] | undefined,
  fallback: number,
  min: number,
  max: number,
) {
  const raw = Array.isArray(value) ? value[0] : value
  const parsed = raw === undefined ? Number.NaN : Number.parseInt(raw, 10)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

/**
 * V2.1.0 性能基线页（D13.1）。
 * - 仅在开发环境或显式 `SNAP3D_PERF_HARNESS=1` 时可用；
 * - 参数：nodes=50|200|500，duration=10，warmup=2，hdri=studio|outdoor|neutral；
 *   render=raw|optimized（是否走 OptimizedMeshLayer），geometry=shared|unique
 *   （unique 关闭实例化、只保留静态合批），autorotate=0|1（截图对拍时关闭）；
 * - 指标写入 `window.__SNAP3D_PERF_RESULT__`，由 scripts/perf/run.mjs 通过 CDP 读取。
 */
export default async function PerfPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (process.env.NODE_ENV === 'production' && process.env.SNAP3D_PERF_HARNESS !== '1') {
    notFound()
  }

  const params = await searchParams
  const nodes = positiveInt(params.nodes, 200, 10, 500)
  const duration = positiveInt(params.duration, 10, 3, 60)
  const warmup = positiveInt(params.warmup, 2, 0, 30)
  const rawHdri = first(params.hdri)
  const hdri = HDRI_PRESETS.find((preset) => preset.key === rawHdri)?.key ?? null
  const renderMode: PerfRenderMode = first(params.render) === 'optimized' ? 'optimized' : 'raw'
  const geometryMode: PerfGeometryMode = first(params.geometry) === 'unique' ? 'unique' : 'shared'
  const autoRotate = first(params.autorotate) !== '0'

  return (
    <PerfRunner
      nodes={nodes}
      durationSeconds={duration}
      warmupSeconds={warmup}
      hdri={hdri}
      renderMode={renderMode}
      geometryMode={geometryMode}
      autoRotate={autoRotate}
    />
  )
}
