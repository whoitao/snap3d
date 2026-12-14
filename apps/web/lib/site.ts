/**
 * 站点绝对地址：robots / sitemap / 分享页 canonical 共用。
 * 生产使用 www 主域，apex 会 308 跳转到 www；本地或预览可用环境变量覆盖。
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_S3D_SITE_URL || 'https://www.snap3d.top').replace(
  /\/+$/,
  '',
)

export const SITE_NAME = 'Snap3D'

/** 文件路由 app/opengraph-image.tsx 生成的默认分享图。 */
export const DEFAULT_OG_IMAGE = {
  url: '/opengraph-image',
  width: 1200,
  height: 630,
  alt: 'Snap3D — browser-based 3D modeling and scene building',
}
