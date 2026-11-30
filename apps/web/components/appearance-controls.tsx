'use client'

import { LOCALE_LABELS } from '@snap3d/shared'
import { useRef } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { THEME_MODES, type ThemeMode } from '@/lib/preferences'

/** 图标按钮样式的顶栏外观控制：与 oceancyber web 风格一致，保留下拉交互。 */
export function AppearanceControls() {
  const { locale, themeMode, setLocale, setThemeMode } = useWebPreferences()
  const localeRef = useRef<HTMLSelectElement>(null)
  const themeRef = useRef<HTMLSelectElement>(null)

  // 点击按钮时让原生 select 获得焦点并展开下拉。
  const triggerSelect = (target: HTMLSelectElement | null) => {
    if (!target) return
    target.focus()
    try {
      target.showPicker()
    } catch {
      // 降级：旧浏览器不支持 showPicker，仅 focus 也能用键盘操作。
    }
  }

  // 主题 button 图标根据当前 mode 选择
  const ThemeIcon = () => {
    const sun = (
      <svg
        width={18}
        height={18}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </svg>
    )
    const moon = (
      <svg
        width={18}
        height={18}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
      </svg>
    )
    const monitor = (
      <svg
        width={18}
        height={18}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <path d="M8 21h8M12 17v4" />
      </svg>
    )
    if (themeMode === 'light') return sun
    if (themeMode === 'dark') return moon
    return monitor
  }

  const GlobeIcon = () => (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
    </svg>
  )

  return (
    <div className="appearance-controls">
      <div className="control-slot">
        <button
          type="button"
          className="icon-button"
          aria-label="Language"
          title={LOCALE_LABELS[locale as keyof typeof LOCALE_LABELS] ?? locale}
          onClick={(event) => {
            event.preventDefault()
            triggerSelect(localeRef.current)
          }}
        >
          <GlobeIcon />
        </button>
        <select
          ref={localeRef}
          className="hidden-select"
          value={locale}
          onChange={(event) => setLocale(event.target.value)}
          aria-label="Language"
        >
          {Object.entries(LOCALE_LABELS).map(([value, label]) => (
            <option value={value} key={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      <div className="control-slot">
        <button
          type="button"
          className="icon-button"
          aria-label="Theme"
          title={`Theme: ${themeMode}`}
          onClick={(event) => {
            event.preventDefault()
            triggerSelect(themeRef.current)
          }}
        >
          <ThemeIcon />
        </button>
        <select
          ref={themeRef}
          className="hidden-select"
          value={themeMode}
          onChange={(event) => setThemeMode(event.target.value as ThemeMode)}
          aria-label="Theme"
        >
          {THEME_MODES.map((mode) => (
            <option value={mode} key={mode}>
              {mode}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
