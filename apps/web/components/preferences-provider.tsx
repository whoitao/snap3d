'use client'

import { getWebMessages, isRtlLanguage, type WebMessages } from '@snap3d/shared'
import { usePathname, useRouter } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { isPublicLocalizedPath, localizedPath, stripLocalePrefix } from '@/lib/locale-routing'
import {
  DEFAULT_WEB_LOCALE,
  LOCALE_COOKIE,
  THEME_COOKIE,
  resolveTheme,
  writeClientPreference,
  type ResolvedTheme,
  type ThemeMode,
} from '@/lib/preferences'

interface WebPreferencesContextValue {
  locale: string
  messages: WebMessages
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  setLocale: (locale: string) => void
  setThemeMode: (mode: ThemeMode) => void
}

const WebPreferencesContext = createContext<WebPreferencesContextValue | null>(null)

export function useWebPreferences(): WebPreferencesContextValue {
  const value = useContext(WebPreferencesContext)
  if (!value) throw new Error('useWebPreferences must be used within WebPreferencesProvider')
  return value
}

interface WebPreferencesProviderProps {
  initialLocale: string
  initialThemeMode: ThemeMode
  initialResolvedTheme: ResolvedTheme
  children: ReactNode
}

export function WebPreferencesProvider({
  initialLocale,
  initialThemeMode,
  initialResolvedTheme,
  children,
}: WebPreferencesProviderProps) {
  const router = useRouter()
  const pathname = usePathname()
  const [locale, setLocaleState] = useState(initialLocale)
  const [themeMode, setThemeModeState] = useState(initialThemeMode)
  const [systemDark, setSystemDark] = useState(initialResolvedTheme === 'dark')

  useEffect(() => setLocaleState(initialLocale), [initialLocale])
  useEffect(() => setThemeModeState(initialThemeMode), [initialThemeMode])

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)')
    setSystemDark(query.matches)

    const handler = (event: MediaQueryListEvent) => setSystemDark(event.matches)
    query.addEventListener('change', handler)
    return () => query.removeEventListener('change', handler)
  }, [])

  const resolvedTheme = resolveTheme(themeMode, systemDark)

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = resolvedTheme
    root.style.colorScheme = resolvedTheme
  }, [resolvedTheme])

  const setLocale = useCallback(
    (next: string) => {
      // 语言来自 languages 表，允许任意启用语言；界面文案缺失时由消息表自动回退。
      const resolved = next.trim() || DEFAULT_WEB_LOCALE
      writeClientPreference(LOCALE_COOKIE, resolved)
      document.documentElement.lang = resolved
      document.documentElement.dir = isRtlLanguage(resolved) ? 'rtl' : 'ltr'
      setLocaleState(resolved)

      // 公开页使用语言 URL，切换语言时同步地址栏，保证分享与索引指向正确版本。
      // 必须整页跳转：proxy 把带语言前缀的路径重写到同一条内部路由，客户端软导航会被
      // 服务端判定为同路由导航而返回空载荷，正文会停留在旧语言。
      if (isPublicLocalizedPath(pathname)) {
        const target = localizedPath(resolved, stripLocalePrefix(pathname))
        if (target !== pathname) {
          window.location.assign(target)
          return
        }
      }
      router.refresh()
    },
    [pathname, router],
  )

  const setThemeMode = useCallback((next: ThemeMode) => {
    writeClientPreference(THEME_COOKIE, next)
    setThemeModeState(next)
  }, [])

  const messages = useMemo(() => getWebMessages(locale), [locale])

  const value = useMemo<WebPreferencesContextValue>(
    () => ({ locale, messages, themeMode, resolvedTheme, setLocale, setThemeMode }),
    [locale, messages, themeMode, resolvedTheme, setLocale, setThemeMode],
  )

  return <WebPreferencesContext.Provider value={value}>{children}</WebPreferencesContext.Provider>
}
