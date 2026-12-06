import type { Metadata } from 'next'
import { notFound } from 'next/navigation'

import { LodRunner } from './lod-runner'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Snap3D · LOD 视觉检查',
  robots: { index: false, follow: false },
}

/**
 * D13.5 视觉检查页：固定相机距离下对比程序化曲面全精度/预览档。
 * 只在开发环境或显式 SNAP3D_PERF_HARNESS=1 时开放。
 */
export default async function PerfLodPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  if (process.env.NODE_ENV === 'production' && process.env.SNAP3D_PERF_HARNESS !== '1') {
    notFound()
  }
  const params = await searchParams
  const raw = Array.isArray(params.preview) ? params.preview[0] : params.preview
  const preview = raw === '1' || raw === 'true'
  return <LodRunner preview={preview} />
}
