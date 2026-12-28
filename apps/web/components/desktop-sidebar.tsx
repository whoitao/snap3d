'use client'

import type { SessionUser } from '@snap3d/shared'
import {
  BookOpen,
  LayoutDashboard,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'

import { AppearanceControls } from '@/components/appearance-controls'
import { useWebPreferences } from '@/components/preferences-provider'
import { TruncatedText } from '@/components/truncated-text'
import { apiFetch } from '@/lib/api'
import { getDocsMessages } from '@/lib/docs'
import { storageUrl } from '@/lib/storage'

interface DesktopSidebarProps {
  user: SessionUser | null
}

const COLLAPSE_KEY = 's3d.desktopSidebar.collapsed'

/**
 * 桌面壳左侧导航：仅在 data-shell="desktop" 时显示（Tauri 注入或 ?shell=desktop 预览）。
 * 浏览器默认仍使用顶部 header。
 */
export function DesktopSidebar({ user }: DesktopSidebarProps) {
  const { locale, messages } = useWebPreferences()
  const docsMessages = getDocsMessages(locale)
  const pathname = usePathname()
  const [collapsed, setCollapsed] = useState(false)
  const [shellActive, setShellActive] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    const shell = new URLSearchParams(window.location.search).get('shell')
    // 已发布的旧版桌面壳没有 data-shell 标记，用桥对象兜底识别。
    const inDesktopShell =
      '__SNAP3D_DESKTOP__' in window || '__TAURI_INTERNALS__' in window || '__TAURI__' in window
    if (shell === 'desktop' || inDesktopShell) {
      document.documentElement.dataset.shell = 'desktop'
    }
    setShellActive(document.documentElement.dataset.shell === 'desktop')

    try {
      if (window.localStorage.getItem(COLLAPSE_KEY) === '1') setCollapsed(true)
    } catch {
      // 隐私模式下 localStorage 不可用，保持展开。
    }
  }, [])

  useEffect(() => {
    if (!shellActive) return
    document.documentElement.dataset.sidebar = collapsed ? 'collapsed' : 'expanded'
  }, [collapsed, shellActive])

  const toggleCollapsed = () => {
    const next = !collapsed
    setCollapsed(next)
    try {
      window.localStorage.setItem(COLLAPSE_KEY, next ? '1' : '0')
    } catch {
      // 忽略存储失败。
    }
  }

  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    try {
      await apiFetch('/v1/auth/logout', { method: 'POST' })
    } catch {
      // 会话可能已过期；仍然回到首页。
    } finally {
      window.location.replace('/')
    }
  }

  // 编辑器使用自有顶栏与满屏画布；普通浏览器不渲染桌面侧栏，避免隐藏链接参与预取。
  if (!shellActive || pathname?.startsWith('/editor')) return null

  const workspaceActive = pathname?.startsWith('/workspace') ?? false
  const docsActive = pathname?.startsWith('/docs') ?? false
  const accountActive = pathname?.startsWith('/user') ?? false
  const toggleLabel = collapsed ? messages.sidebarExpand : messages.sidebarCollapse
  const avatarSrc = user ? storageUrl(user.avatarUrl) : null

  return (
    <aside className="desktop-sidebar" data-collapsed={collapsed ? 'true' : 'false'}>
      <div className="dsb-head">
        <Link href="/" className="dsb-brand" title={messages.appName}>
          <img src="/favicon.svg" alt="" width={26} height={26} />
          <span>{messages.appName}</span>
        </Link>
        <button
          type="button"
          className="dsb-toggle"
          aria-label={toggleLabel}
          title={toggleLabel}
          onClick={toggleCollapsed}
        >
          {collapsed ? (
            <PanelLeftOpen size={16} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={16} aria-hidden="true" />
          )}
        </button>
      </div>

      <nav className="dsb-nav">
        {user && (
          <Link
            href="/workspace"
            className={workspaceActive ? 'dsb-link is-active' : 'dsb-link'}
            aria-current={workspaceActive ? 'page' : undefined}
            title={collapsed ? messages.navWorkspace : undefined}
          >
            <LayoutDashboard size={17} aria-hidden="true" />
            <span className="dsb-label">{messages.navWorkspace}</span>
          </Link>
        )}
        <Link
          href="/docs"
          className={docsActive ? 'dsb-link is-active' : 'dsb-link'}
          aria-current={docsActive ? 'page' : undefined}
          title={collapsed ? docsMessages.navDocs : undefined}
        >
          <BookOpen size={17} aria-hidden="true" />
          <span className="dsb-label">{docsMessages.navDocs}</span>
        </Link>
      </nav>

      <div className="dsb-foot">
        {shellActive && <AppearanceControls variant="sidebar" />}

        {user ? (
          <div className="dsb-account">
            <Link
              href="/user"
              className={accountActive ? 'dsb-account-link is-active' : 'dsb-account-link'}
              aria-label={messages.accountTitle}
              title={collapsed ? `${user.displayName} · ${user.email}` : undefined}
            >
              <span className="dsb-avatar" aria-hidden="true">
                {avatarSrc ? (
                  <img src={avatarSrc} alt="" />
                ) : (
                  user.displayName.slice(0, 1).toUpperCase()
                )}
              </span>
              <span className="dsb-account-text">
                <strong>{user.displayName}</strong>
                <TruncatedText text={user.email} />
              </span>
            </Link>
            <button
              type="button"
              className="dsb-icon-button"
              aria-label={messages.signOut}
              title={messages.signOut}
              disabled={signingOut}
              onClick={handleSignOut}
            >
              <LogOut size={16} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <Link
            href="/login"
            className="dsb-signin"
            title={collapsed ? messages.signIn : undefined}
          >
            <LogIn size={16} aria-hidden="true" />
            <span>{messages.signIn}</span>
          </Link>
        )}
      </div>
    </aside>
  )
}
