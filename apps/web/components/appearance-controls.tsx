'use client'

import { LOCALE_LABELS } from '@snap3d/shared'
import { ChevronDown, Globe, Moon, Sun } from 'lucide-react'
import { useEffect, useRef } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { THEME_MODES, type ThemeMode } from '@/lib/preferences'

interface AppearanceControlsProps {
  /** header：滑动开关 + 下拉；panel：设置页的三态主题与语言下拉。 */
  variant?: 'header' | 'panel'
}

/**
 * 顶栏外观控制，交互与 oceancyber web 一致：
 * 主题为左右滑动的开关（浅色 ↔ 深色），语言为下拉框。
 */
export function AppearanceControls({ variant = 'header' }: AppearanceControlsProps) {
  const { locale, messages, themeMode, resolvedTheme, setLocale, setThemeMode } =
    useWebPreferences()

  if (variant === 'panel') {
    const themeLabel: Record<ThemeMode, string> = {
      light: messages.themeLight,
      dark: messages.themeDark,
      system: messages.themeSystem,
    }

    return (
      <div className="appearance-panel">
        <label className="field">
          <span>{messages.themeLabel}</span>
          <select
            value={themeMode}
            onChange={(event) => setThemeMode(event.target.value as ThemeMode)}
            aria-label={messages.themeLabel}
          >
            {THEME_MODES.map((mode) => (
              <option value={mode} key={mode}>
                {themeLabel[mode]}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>{messages.languageLabel}</span>
          <select
            value={locale}
            onChange={(event) => setLocale(event.target.value)}
            aria-label={messages.languageLabel}
          >
            {Object.entries(LOCALE_LABELS).map(([value, label]) => (
              <option value={value} key={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
    )
  }

  const isDark = resolvedTheme === 'dark'
  const themeActionLabel = isDark ? messages.themeLight : messages.themeDark

  return (
    <div className="appearance-controls">
      <button
        type="button"
        role="switch"
        aria-checked={isDark}
        className="theme-switch"
        aria-label={`${messages.themeLabel}: ${themeActionLabel}`}
        title={`${messages.themeLabel}: ${themeActionLabel}`}
        onClick={() => setThemeMode(isDark ? 'light' : 'dark')}
      >
        <span className="theme-switch-icon is-sun" aria-hidden="true">
          <Sun size={14} />
        </span>
        <span className="theme-switch-icon is-moon" aria-hidden="true">
          <Moon size={14} />
        </span>
        <span className="theme-switch-knob" aria-hidden="true" />
      </button>

      <LocaleSwitcher />
    </div>
  )
}

/** 语言下拉：<details> 承载展开态，点击外部或 Esc 收起。 */
function LocaleSwitcher() {
  const { locale, messages, setLocale } = useWebPreferences()
  const detailsRef = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    const element = detailsRef.current
    if (!element) return

    const onPointerDown = (event: MouseEvent) => {
      if (element.open && !element.contains(event.target as Node)) element.open = false
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') element.open = false
    }

    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  const currentLabel = LOCALE_LABELS[locale as keyof typeof LOCALE_LABELS] ?? locale

  return (
    <details className="locale-switcher" ref={detailsRef}>
      <summary
        aria-label={`${messages.languageLabel}: ${currentLabel}`}
        title={`${messages.languageLabel}: ${currentLabel}`}
      >
        <Globe size={16} aria-hidden="true" />
        <ChevronDown size={14} className="locale-chevron" aria-hidden="true" />
      </summary>

      <ul className="locale-menu">
        {Object.entries(LOCALE_LABELS).map(([value, label]) => (
          <li key={value}>
            <button
              type="button"
              className={value === locale ? 'is-active' : undefined}
              aria-current={value === locale ? 'true' : undefined}
              onClick={() => {
                if (detailsRef.current) detailsRef.current.open = false
                if (value !== locale) setLocale(value)
              }}
            >
              <span>{label}</span>
              {value === locale && <span aria-hidden="true">✓</span>}
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
