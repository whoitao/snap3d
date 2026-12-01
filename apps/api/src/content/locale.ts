import type { LanguageView } from '@snap3d/shared'

/**
 * 内容语言解析：query.locale → Accept-Language → 默认语言。
 * 只接受启用语言；大小写与基础语言（zh）都会尝试匹配。
 */
export function resolveContentLocale(
  requested: string | undefined,
  acceptLanguage: string | null | undefined,
  languages: LanguageView[],
): string {
  const enabled = languages.filter((language) => language.isEnabled)
  const enabledSet = new Set(enabled.map((language) => language.code))
  const byLower = new Map(enabled.map((language) => [language.code.toLowerCase(), language.code]))
  const defaultLocale =
    languages.find((language) => language.isDefault)?.code ?? languages[0]?.code ?? 'zh-CN'

  const pick = (value: string | null | undefined): string | null => {
    const tag = value?.trim()
    if (!tag) return null
    if (enabledSet.has(tag)) return tag

    const exact = byLower.get(tag.toLowerCase())
    if (exact) return exact

    const base = tag.split('-')[0]?.toLowerCase()
    if (!base) return null
    return (
      enabled.find((language) => language.code.toLowerCase().split('-')[0] === base)?.code ?? null
    )
  }

  const fromQuery = pick(requested)
  if (fromQuery) return fromQuery

  if (acceptLanguage) {
    for (const part of acceptLanguage.split(',')) {
      const matched = pick(part.split(';')[0])
      if (matched) return matched
    }
  }

  return defaultLocale
}
