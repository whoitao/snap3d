import type { CSSProperties } from 'react'

const FACES = ['front', 'back', 'right', 'left', 'top', 'bottom'] as const

/** 设计稿基准：88px 方块、40px 立方体、20px 半棱长、272px 透视。 */
const BASE_SIZE = 88
const BASE_CUBE = 40
const BASE_DEPTH = 20
const BASE_RADIUS = 22
const BASE_PERSPECTIVE = 272

interface LoadingLogoProps {
  /** 外层圆角方块边长（px）；立方体、透视、圆角按 88px 设计稿等比缩放。 */
  size?: number
  /** 一圈旋转时长；默认与编辑器加载页一致。 */
  spinDuration?: string
  className?: string
}

/**
 * 通用加载动画：CSS 3D 立方体（6 个透明面 + perspective），
 * 细线框旋转时始终保留纵深棱线；纯 CSS，无脚本或异步资源依赖。
 */
export function LoadingLogo({
  size = BASE_SIZE,
  spinDuration = '3.5s',
  className,
}: LoadingLogoProps) {
  const scale = size / BASE_SIZE
  const style = {
    '--loading-logo-tile': `${size}px`,
    '--loading-logo-cube': `${BASE_CUBE * scale}px`,
    '--loading-logo-depth': `${BASE_DEPTH * scale}px`,
    '--loading-logo-radius': `${BASE_RADIUS * scale}px`,
    '--loading-logo-perspective': `${BASE_PERSPECTIVE * scale}px`,
    '--loading-logo-spin': spinDuration,
  } as CSSProperties

  return (
    <div
      className={className ? `loading-logo ${className}` : 'loading-logo'}
      style={style}
      aria-hidden="true"
    >
      <div className="loading-logo-cube">
        {FACES.map((face) => (
          <span key={face} className={`loading-logo-face is-${face}`} />
        ))}
      </div>
    </div>
  )
}
