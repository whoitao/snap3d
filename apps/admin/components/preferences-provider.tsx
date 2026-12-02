'use client'

import { getAdminMessages, isRtlLanguage, type AdminMessages } from '@snap3d/shared'
import { App as AntdApp, ConfigProvider, theme as antdTheme, type ThemeConfig } from 'antd'
import { useRouter } from 'next/navigation'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import { antdLocaleFor } from '@/lib/antd-locale'
import {
  LOCALE_COOKIE,
  THEME_COOKIE,
  resolveTheme,
  writeClientPreference,
  type ResolvedTheme,
  type ThemeMode,
} from '@/lib/preferences'

interface PreferencesContextValue {
  locale: string
  messages: AdminMessages
  themeMode: ThemeMode
  resolvedTheme: ResolvedTheme
  setLocale: (locale: string) => void
  setThemeMode: (mode: ThemeMode) => void
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null)

export function useAdminPreferences(): PreferencesContextValue {
  const value = useContext(PreferencesContext)
  if (!value) throw new Error('useAdminPreferences must be used within PreferencesProvider')
  return value
}

interface PreferencesProviderProps {
  initialLocale: string
  initialThemeMode: ThemeMode
  initialResolvedTheme: ResolvedTheme
  children: ReactNode
}

export function PreferencesProvider({
  initialLocale,
  initialThemeMode,
  initialResolvedTheme,
  children,
}: PreferencesProviderProps) {
  const router = useRouter()
  const [locale, setLocaleState] = useState(initialLocale)
  const [themeMode, setThemeModeState] = useState(initialThemeMode)
  const [systemDark, setSystemDark] = useState(initialResolvedTheme === 'dark')

  // router.refresh() 后服务端会带回新的 Cookie 偏好，这里同步，避免被旧 state 覆盖。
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
      const resolved = next.trim() || 'zh-CN'
      writeClientPreference(LOCALE_COOKIE, resolved)
      document.documentElement.lang = resolved
      document.documentElement.dir = isRtlLanguage(resolved) ? 'rtl' : 'ltr'
      setLocaleState(resolved)
      // 服务端组件文案需要重新渲染。
      router.refresh()
    },
    [router],
  )

  const setThemeMode = useCallback((next: ThemeMode) => {
    writeClientPreference(THEME_COOKIE, next)
    setThemeModeState(next)
  }, [])

  const messages = useMemo(() => getAdminMessages(locale), [locale])
  const antdLocale = useMemo(() => antdLocaleFor(locale), [locale])

  const themeConfig = useMemo<ThemeConfig>(() => {
    const isDark = resolvedTheme === 'dark'

    return {
      algorithm: isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
      // 让 cssVar key 跟随主题，切换时整体重建变量作用域。
      cssVar: { key: `s3d-${resolvedTheme}` },
      token: {
        colorPrimary: isDark ? '#6DED9D' : '#0EA5E9',
        colorInfo: isDark ? '#6DED9D' : '#0EA5E9',
        colorBgLayout: 'var(--oc-page-bg)',
        colorBgContainer: 'var(--oc-card-bg)',
        colorBgElevated: 'var(--oc-elevated-bg)',
        colorBorderSecondary: 'var(--oc-card-border)',
        borderRadius: 10,
        controlHeight: 34,
        fontFamily:
          'var(--font-sans, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif)',
      },
      components: {
        Menu: {
          itemBorderRadius: 14,
          subMenuItemBorderRadius: 14,
          itemMarginInline: 8,
          itemSelectedBg: 'var(--oc-menu-selected-bg)',
          itemSelectedColor: 'var(--oc-menu-selected-color)',
        },
        Button: isDark
          ? {
              primaryColor: '#0A1F14',
              primaryShadow: '0 8px 20px rgba(109, 237, 157, 0.24)',
            }
          : {
              primaryShadow: '0 8px 20px rgba(14, 165, 233, 0.28)',
            },
        Tag: {
          defaultBg: 'var(--oc-tag-bg)',
          tagBorderlessBg: 'var(--oc-tag-bg)',
        },
        Table: {
          // 默认 / 紧凑两种尺寸的单元格上下内边距统一为 6px（对应 --ant-table-cell-padding-block）。
          cellPaddingBlock: 6,
          cellPaddingBlockSM: 6,

          borderRadius: 0,
          headerBorderRadius: 0,
          headerBg: 'var(--oc-table-head-bg)',
          headerSplitColor: 'var(--oc-card-border)',
          borderColor: 'var(--oc-card-border)',
          rowHoverBg: 'var(--oc-row-hover-bg)',
        },
      },
    }
  }, [resolvedTheme])

  const value = useMemo<PreferencesContextValue>(
    () => ({ locale, messages, themeMode, resolvedTheme, setLocale, setThemeMode }),
    [locale, messages, themeMode, resolvedTheme, setLocale, setThemeMode],
  )

  return (
    <ConfigProvider
      locale={antdLocale}
      direction={isRtlLanguage(locale) ? 'rtl' : 'ltr'}
      theme={themeConfig}
    >
      <AntdApp>
        <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>
      </AntdApp>
    </ConfigProvider>
  )
}
