'use client'

import type { LanguageView, SessionUser } from '@snap3d/shared'
import { App, Avatar, Menu, Popover, theme as antdTheme, type MenuProps } from 'antd'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { AppIcon } from '@/components/app-icon'
import { useAdminPreferences } from '@/components/preferences-provider'
import { apiFetch } from '@/lib/api'
import type { ThemeMode } from '@/lib/preferences'

const THEME_PREFIX = 'theme:'
const LOCALE_PREFIX = 'locale:'

const FALLBACK_LANGUAGES = [
  { value: 'zh-CN', label: '简体中文 (zh-CN)' },
  { value: 'en-US', label: 'English (en-US)' },
]

/**
 * 侧栏底部的账号入口：鼠标滑过弹出菜单，外观子菜单里可切换语言与主题。
 */
export function AccountMenu({ admin, collapsed }: { admin: SessionUser; collapsed: boolean }) {
  const router = useRouter()
  const { message } = App.useApp()
  const {
    messages: t,
    locale,
    themeMode,
    resolvedTheme,
    setLocale,
    setThemeMode,
  } = useAdminPreferences()
  const {
    token: { colorPrimary, colorFillSecondary, colorTextTertiary },
  } = antdTheme.useToken()
  const [open, setOpen] = useState(false)
  const [languages, setLanguages] = useState(FALLBACK_LANGUAGES)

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

  const items = useMemo<MenuProps['items']>(
    () => [
      {
        key: 'appearance',
        icon: <AppIcon name="appearance" />,
        label: t.appearanceLabel,
        popupClassName: 'oc-account-menu',
        children: [
          {
            key: 'language',
            icon: <AppIcon name="languages" />,
            label: t.languageLabel,
            popupClassName: 'oc-account-menu',
            children: languages.map((language) => ({
              key: `${LOCALE_PREFIX}${language.value}`,
              label: language.label,
            })),
          },
          {
            key: 'theme',
            icon: <AppIcon name="palette" />,
            label: t.themeLabel,
            popupClassName: 'oc-account-menu',
            children: [
              { key: `${THEME_PREFIX}light`, icon: <AppIcon name="sun" />, label: t.themeLight },
              { key: `${THEME_PREFIX}dark`, icon: <AppIcon name="moon" />, label: t.themeDark },
              {
                key: `${THEME_PREFIX}system`,
                icon: <AppIcon name="monitor" />,
                label: t.themeSystem,
              },
            ],
          },
        ],
      },
      { type: 'divider' },
      { key: 'signout', icon: <AppIcon name="logout" />, label: t.signOut, danger: true },
    ],
    [t, languages],
  )

  const handleLogout = useCallback(async () => {
    try {
      await apiFetch<null>('/v1/auth/logout', { method: 'POST' })
    } catch {
      // 会话可能已过期，忽略错误并直接回登录页。
    }
    message.success(t.signedOut)
    router.replace('/login')
  }, [message, router, t.signedOut])

  const handleSelect = ({ key }: { key: string }) => {
    if (key === 'signout') {
      void handleLogout()
      return
    }

    setOpen(false)

    if (key.startsWith(THEME_PREFIX)) {
      setThemeMode(key.slice(THEME_PREFIX.length) as ThemeMode)
      return
    }
    if (key.startsWith(LOCALE_PREFIX)) setLocale(key.slice(LOCALE_PREFIX.length))
  }

  return (
    <Popover
      trigger="hover"
      placement="topLeft"
      arrow={false}
      open={open}
      onOpenChange={setOpen}
      mouseEnterDelay={0.12}
      styles={{ container: { padding: 4 } }}
      content={
        <Menu
          className="oc-account-menu"
          mode="vertical"
          triggerSubMenuAction="hover"
          selectable
          selectedKeys={[`${THEME_PREFIX}${themeMode}`, `${LOCALE_PREFIX}${locale}`]}
          items={items}
          onClick={handleSelect}
          style={{ width: 200, padding: 0, borderInlineEnd: 'none', background: 'transparent' }}
        />
      }
    >
      <button
        type="button"
        className="oc-account-trigger"
        aria-label={admin.displayName}
        aria-haspopup="menu"
        aria-expanded={open}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          width: '100%',
          padding: '8px 10px',
          border: 'none',
          borderRadius: 8,
          cursor: 'pointer',
          background: open ? colorFillSecondary : 'transparent',
          color: 'inherit',
          font: 'inherit',
          textAlign: 'left',
        }}
      >
        <Avatar
          size={28}
          style={{
            backgroundColor: colorPrimary,
            // 暗色主题强调色是亮天蓝，白字对比不足，改用深色字。
            color: resolvedTheme === 'dark' ? '#082F49' : '#fff',
            fontSize: 12,
            flex: '0 0 auto',
          }}
        >
          {admin.displayName.slice(0, 1).toUpperCase()}
        </Avatar>
        {!collapsed && (
          <>
            <span
              style={{
                flex: 1,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {admin.displayName}
            </span>
            <AppIcon name="settings" size={14} style={{ color: colorTextTertiary }} />
          </>
        )}
      </button>
    </Popover>
  )
}
