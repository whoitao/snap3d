'use client'

import { LOCALE_LABELS, SUPPORTED_LOCALES } from '@snap3d/shared'
import { Select, Typography } from 'antd'

import { useAdminPreferences } from '@/components/preferences-provider'
import type { ThemeMode } from '@/lib/preferences'

/** 设置页内的语言与主题控件，共用账号菜单里的偏好存储。 */
export function AppearanceControls() {
  const { messages: t, locale, setLocale, themeMode, setThemeMode } = useAdminPreferences()

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="oc-appearance-row">
        <Typography.Text type="secondary" className="oc-appearance-label">
          {t.languageLabel}
        </Typography.Text>
        <Select
          style={{ width: 300 }}
          value={locale}
          options={SUPPORTED_LOCALES.map((code) => ({
            value: code,
            label: `${LOCALE_LABELS[code]} (${code})`,
          }))}
          onChange={setLocale}
        />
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
