/**
 * 内置 HDRI 环境贴图清单（D10.1）。
 *
 * - 只允许白名单键或站内 `/hdri/*.hdr` 路径，后台不允许填任意外链；
 * - 资产位于 `apps/web/public/hdri`，均为 Poly Haven CC0，来源见目录 README；
 * - 缺失 / 非法值返回 null，渲染端回退到「无环境反射」而不是报错。
 */

export interface HdriPreset {
  key: string
  /** 对外展示名（英文，界面文案走 14 语言）。 */
  label: string
  /** 静态资源 URL，相对 Web 根路径。 */
  url: string
  /** 后台选择器缩略预览（等距柱状投影 WebP），与 HDR 同目录。 */
  preview: string
}

export const HDRI_PRESETS: readonly HdriPreset[] = Object.freeze([
  { key: 'studio', label: 'Studio', url: '/hdri/studio.hdr', preview: '/hdri/studio-preview.webp' },
  {
    key: 'outdoor',
    label: 'Outdoor',
    url: '/hdri/outdoor.hdr',
    preview: '/hdri/outdoor-preview.webp',
  },
  {
    key: 'neutral',
    label: 'Neutral',
    url: '/hdri/neutral.hdr',
    preview: '/hdri/neutral-preview.webp',
  },
])

export type HdriKey = (typeof HDRI_PRESETS)[number]['key']

const HDRI_KEYS = new Set<string>(HDRI_PRESETS.map((preset) => preset.key))

/** 站内相对路径兜底，仅允许 /hdri/ 下的 hdr/exr 文件。 */
const HDRI_URL_PATTERN = /^\/hdri\/[A-Za-z0-9._-]+\.(?:hdr|exr)$/i

export function isHdriKey(value: unknown): value is HdriKey {
  return typeof value === 'string' && HDRI_KEYS.has(value)
}

/** 把后台保存的键/路径解析为可加载 URL；无法解析时返回 null。 */
export function resolveHdriUrl(value: string | null | undefined): string | null {
  if (!value) return null
  const preset = HDRI_PRESETS.find((item) => item.key === value)
  if (preset) return preset.url
  if (HDRI_URL_PATTERN.test(value)) return value
  return null
}
