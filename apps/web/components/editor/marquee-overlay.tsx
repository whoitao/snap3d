'use client'

import { useEditorStore } from './editor-store'

/** 框选/套索的屏幕覆盖层；只负责绘制，不拦截指针。 */
export function MarqueeOverlay() {
  const overlay = useEditorStore((state) => state.marqueeOverlay)
  if (!overlay || overlay.points.length === 0) return null

  const xs = overlay.points.map((point) => point.x)
  const ys = overlay.points.map((point) => point.y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const width = Math.max(...xs) - left
  const height = Math.max(...ys) - top

  return (
    <div className="marquee-overlay" aria-hidden="true">
      {overlay.mode === 'box' ? (
        <div
          className={
            overlay.subtractive
              ? 'marquee-rect is-subtractive'
              : overlay.additive
                ? 'marquee-rect is-additive'
                : 'marquee-rect'
          }
          style={{ left, top, width, height }}
        />
      ) : (
        <svg className="marquee-svg" width="100%" height="100%">
          <polygon
            className="marquee-polygon"
            points={overlay.points.map((point) => `${point.x},${point.y}`).join(' ')}
          />
        </svg>
      )}
    </div>
  )
}
