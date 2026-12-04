'use client'

import { useEffect, useState } from 'react'

import { storageUrl } from '@/lib/storage'

interface ThumbnailCellProps {
  src?: string | null
  /** 无图时的底色；材质色块使用它的 baseColor。 */
  fallbackColor?: string
  width: number
  height: number
  fit?: 'contain' | 'cover'
}

/** 列表首列缩略图：有图显示图，无图显示占位块，材质可回退到自身颜色。 */
export function ThumbnailCell({
  src,
  fallbackColor,
  width,
  height,
  fit = 'contain',
}: ThumbnailCellProps) {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
  }, [src])

  const url = storageUrl(src)
  const showImage = Boolean(url) && !failed

  return (
    <div
      style={{
        width,
        height,
        flex: 'none',
        borderRadius: 6,
        overflow: 'hidden',
        background: fallbackColor ?? 'rgba(127,127,127,0.08)',
        border: `1px ${fallbackColor ? 'solid' : 'dashed'} var(--oc-card-border)`,
      }}
    >
      {showImage ? (
        <img
          src={url ?? undefined}
          alt=""
          loading="lazy"
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%', objectFit: fit, display: 'block' }}
        />
      ) : null}
    </div>
  )
}
