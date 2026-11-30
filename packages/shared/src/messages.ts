/**
 * 产品语言与界面文案的基础约定。
 * 首期支持简体中文与英文；新增语言时在这里扩展白名单与错误文案。
 */
export const SUPPORTED_LOCALES = ['zh-CN', 'en-US'] as const

export type Locale = (typeof SUPPORTED_LOCALES)[number]

export const DEFAULT_LOCALE: Locale = 'zh-CN'

export const LOCALE_LABELS: Record<Locale, string> = {
  'zh-CN': '简体中文',
  'en-US': 'English',
}

/** 接受 `zh-CN,zh;q=0.9` 或普通语言标签，非法值回退默认语言。 */
export function resolveLocale(value: string | null | undefined): Locale {
  const tag = value?.split(',')[0]?.split(';')[0]?.trim().toLowerCase()
  if (!tag) return DEFAULT_LOCALE
  if (tag.startsWith('zh')) return 'zh-CN'
  if (tag.startsWith('en')) return 'en-US'
  return DEFAULT_LOCALE
}

export function isSupportedLocale(value: string | null | undefined): value is Locale {
  return SUPPORTED_LOCALES.includes(value as Locale)
}

/** 首期两种语言均为 LTR；保留该函数供后续 RTL 语言使用。 */
export function isRtlLanguage(locale: string): boolean {
  const tag = locale.toLowerCase()
  return ['ar', 'he', 'fa', 'ur'].some((prefix) => tag.startsWith(prefix))
}
