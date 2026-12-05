import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { HDRI_PRESETS } from '@snap3d/shared'

import { PerfRunner } from './perf-runner'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Snap3D · 性能基线',
  robots: { index: false, follow: false },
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
  const rawHdri = Array.isArray(params.hdri) ? params.hdri[0] : params.hdri
  const hdri = HDRI_PRESETS.find((preset) => preset.key === rawHdri)?.key ?? null

  return <PerfRunner nodes={nodes} durationSeconds={duration} warmupSeconds={warmup} hdri={hdri} />
}
