'use client'

import { LOCALE_LABELS, type LanguageView } from '@snap3d/shared'
import { Check, ChevronDown, Globe, Moon, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { SelectField } from '@/components/select-field'
import { cachedFetch } from '@/lib/api'
import { THEME_MODES, type ThemeMode } from '@/lib/preferences'

interface LanguageOption {
  value: string
  label: string
}

interface AppearanceControlsProps {
  /** header：滑动开关 + 下拉；panel：设置页的三态主题与语言下拉；sidebar：桌面壳侧栏的两行控件。 */
  variant?: 'header' | 'panel' | 'sidebar'
}

const FALLBACK_LANGUAGES: LanguageOption[] = Object.entries(LOCALE_LABELS).map(
  ([value, label]) => ({ value, label }),
)

/**
 * 顶栏外观控制，交互与 oceancyber web 一致：
 * 主题为左右滑动的开关（浅色 ↔ 深色），语言为下拉框。
 */
export function AppearanceControls({ variant = 'header' }: AppearanceControlsProps) {
  const { locale, messages, themeMode, resolvedTheme, setLocale, setThemeMode } =
    useWebPreferences()
  const [languages, setLanguages] = useState<LanguageOption[]>(FALLBACK_LANGUAGES)

  useEffect(() => {
    let active = true

    cachedFetch<{ items: LanguageView[] }>('/v1/languages', 300_000)
      .then((data) => {
        if (!active) return
        const options = data.items
          .filter((language) => language.isEnabled)
          .map((language) => ({ value: language.code, label: language.nativeName }))
        if (options.length > 0) setLanguages(options)
      })
      .catch(() => {
        // 加载失败时保留中英文兜底选项。
      })

    return () => {
      active = false
    }
  }, [])

  const isDark = resolvedTheme === 'dark'
  const themeActionLabel = isDark ? messages.themeLight : messages.themeDark
  const themeSwitch = (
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
  )

  if (variant === 'sidebar') {
    return (
      <div className="sidebar-appearance">
        <div className="sidebar-appearance-row">
          <span className="sidebar-appearance-label">{messages.themeLabel}</span>
          {themeSwitch}
        </div>
        <div className="sidebar-appearance-row">
          <span className="sidebar-appearance-label">{messages.languageLabel}</span>
          <LocaleSwitcher languages={languages} />
        </div>
      </div>
    )
  }

  if (variant === 'panel') {
    const themeLabel: Record<ThemeMode, string> = {
      light: messages.themeLight,
      dark: messages.themeDark,
      system: messages.themeSystem,
    }

    return (
      <div className="appearance-panel">
        <div className="field">
          <span>{messages.themeLabel}</span>
          <SelectField
            ariaLabel={messages.themeLabel}
            value={themeMode}
            onChange={(next) => setThemeMode(next as ThemeMode)}
            options={THEME_MODES.map((mode) => ({ value: mode, label: themeLabel[mode] }))}
          />
        </div>

        <div className="field">
          <span>{messages.languageLabel}</span>
          <SelectField
            ariaLabel={messages.languageLabel}
            value={locale}
            onChange={setLocale}
            options={languages}
          />
        </div>
      </div>
    )
  }

  return (
    <div className="appearance-controls">
      {themeSwitch}
      <LocaleSwitcher languages={languages} />
    </div>
  )
}

interface LocaleSwitcherProps {
  languages: LanguageOption[]
}

/** 语言下拉：<details> 承载展开态，点击外部或 Esc 收起。 */
function LocaleSwitcher({ languages }: LocaleSwitcherProps) {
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

  const currentLabel =
    languages.find((language) => language.value === locale)?.label ??
    LOCALE_LABELS[locale as keyof typeof LOCALE_LABELS] ??
    locale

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
        {languages.map(({ value, label }) => (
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
              {value === locale && <Check size={14} aria-hidden="true" />}
            </button>
          </li>
        ))}
      </ul>
    </details>
  )
}
