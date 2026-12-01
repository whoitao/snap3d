'use client'

import { LOCALE_LABELS, SUPPORTED_LOCALES, type LanguageView } from '@snap3d/shared'
import { Select, Typography } from 'antd'
import { useEffect, useState } from 'react'

import { useAdminPreferences } from '@/components/preferences-provider'
import { apiFetch } from '@/lib/api'
import type { ThemeMode } from '@/lib/preferences'

interface LanguageOption {
  value: string
  label: string
}

/** 设置页内的语言与主题控件，共用账号菜单里的偏好存储。 */
export function AppearanceControls() {
  const { messages: t, locale, setLocale, themeMode, setThemeMode } = useAdminPreferences()
  const [languages, setLanguages] = useState<LanguageOption[]>(() =>
    SUPPORTED_LOCALES.map((code) => ({ value: code, label: `${LOCALE_LABELS[code]} (${code})` })),
  )

  useEffect(() => {
    let active = true

    apiFetch<{ items: LanguageView[] }>('/v1/admin/languages')
      .then((data) => {
        if (!active) return
        const options = data.items
          .filter((language) => language.isEnabled)
          .map((language) => ({
            value: language.code,
            label: `${language.nativeName} (${language.code})`,
          }))
        if (options.length > 0) setLanguages(options)
      })
      .catch(() => {
        // 加载失败时保留中英文兜底选项。
      })

    return () => {
      active = false
    }
  }, [])

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="oc-appearance-row">
        <Typography.Text type="secondary" className="oc-appearance-label">
          {t.languageLabel}
        </Typography.Text>
        <Select style={{ width: 300 }} value={locale} options={languages} onChange={setLocale} />
      </div>
      <div className="oc-appearance-row">
        <Typography.Text type="secondary" className="oc-appearance-label">
          {t.themeLabel}
        </Typography.Text>
        <Select
          style={{ width: 300 }}
          value={themeMode}
          onChange={(value) => setThemeMode(value as ThemeMode)}
          options={[
            { label: t.themeLight, value: 'light' },
            { label: t.themeDark, value: 'dark' },
            { label: t.themeSystem, value: 'system' },
          ]}
        />
      </div>
    </div>
  )
}
