'use client'

import type { SessionUser } from '@snap3d/shared'
import { ChevronDown, Lock, LogOut, Palette, User, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { AppearanceControls } from '@/components/appearance-controls'
import { useWebPreferences } from '@/components/preferences-provider'
import { TruncatedText } from '@/components/truncated-text'
import { apiFetch } from '@/lib/api'
import { getDocsMessages } from '@/lib/docs'
import { storageUrl } from '@/lib/storage'

interface SiteHeaderProps {
  user: SessionUser | null
}

interface AccountSection {
  id: string
  href: string
  icon: LucideIcon
  label: string
}

const ACCOUNT_MENU_SECTIONS = (
  messages: ReturnType<typeof useWebPreferences>['messages'],
): AccountSection[] => [
  { id: 'profile', href: '/user#profile', icon: User, label: messages.profileTitle },
  { id: 'password', href: '/user#password', icon: Lock, label: messages.passwordTitle },
  {
    id: 'appearance',
    href: '/user#appearance',
    icon: Palette,
    label: messages.appearanceTitle,
  },
]

export function SiteHeader({ user }: SiteHeaderProps) {
  const { locale, messages } = useWebPreferences()
  const docsMessages = getDocsMessages(locale)
  const pathname = usePathname()
  const [signingOut, setSigningOut] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const triggerRef = useRef<HTMLDivElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)

  const handleSignOut = async () => {
    if (signingOut) return
    setSigningOut(true)
    setMenuOpen(false)
    try {
      await apiFetch('/v1/auth/logout', { method: 'POST' })
    } catch {
      // 会话可能已过期；仍然回到首页。
    } finally {
      window.location.replace('/')
    }
  }

  const openMenu = useCallback(() => {
    if (menuTimerRef.current) {
      clearTimeout(menuTimerRef.current)
      menuTimerRef.current = null
    }
    setMenuOpen(true)
  }, [])

  const closeMenu = useCallback(() => {
    if (menuTimerRef.current) clearTimeout(menuTimerRef.current)
    menuTimerRef.current = setTimeout(() => setMenuOpen(false), 120)
  }, [])

  // ESC 关闭；点击外部关闭。
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        triggerRef.current?.focus()
      }
    }
    const onClick = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      setMenuOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onClick)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onClick)
    }
  }, [menuOpen])

  useEffect(
    () => () => {
      if (menuTimerRef.current) clearTimeout(menuTimerRef.current)
    },
    [],
  )

  // 编辑器使用自有顶栏，隐藏全站头部，保持单层导航与满屏画布。
  if (pathname?.startsWith('/editor')) return null

  const navLink = (href: string, label: string) => (
    <Link
      href={href}
      prefetch={href === '/workspace'}
      className={pathname === href ? 'nav-link is-active' : 'nav-link'}
    >
      {label}
    </Link>
  )

  const sections = ACCOUNT_MENU_SECTIONS(messages)
  const avatarSrc = user ? storageUrl(user.avatarUrl) : null

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>{messages.appName}</span>
        </Link>

        <nav className="site-nav">
          {user && navLink('/workspace', messages.navWorkspace)}
          {navLink('/download', messages.navDownload)}
          {navLink('/docs', docsMessages.navDocs)}
        </nav>

        <div className="header-actions">
          <AppearanceControls />
          {user ? (
            <div
              className="account-trigger"
              ref={triggerRef}
              onMouseEnter={openMenu}
              onMouseLeave={closeMenu}
            >
              <button
                type="button"
                className="account-trigger-button"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label={messages.accountTitle}
                onClick={() => setMenuOpen((open) => !open)}
                onFocus={openMenu}
                onBlur={closeMenu}
              >
                <span className="account-avatar" aria-hidden="true">
                  {avatarSrc ? (
                    <img src={avatarSrc} alt="" />
                  ) : (
                    user.displayName.slice(0, 1).toUpperCase()
                  )}
                </span>
                <ChevronDown size={14} className="account-caret" aria-hidden="true" />
              </button>

              {menuOpen && (
                <div
                  className="account-popover"
                  role="menu"
                  ref={popoverRef}
                  onMouseEnter={openMenu}
                  onMouseLeave={closeMenu}
                >
                  <div className="account-popover-header">
                    <strong>{user.displayName}</strong>
                    <TruncatedText text={user.email} />
                  </div>
                  <ul className="account-popover-list">
                    {sections.map((section) => (
                      <li key={section.id} role="none">
                        <Link
                          href={section.href}
                          role="menuitem"
                          className="account-popover-item"
                          onClick={(event) => {
                            setMenuOpen(false)
                            // 已在 /user 时 Next Link 的同页 hash 跳转不会触发 hashchange，
                            // 改为直接更新 location.hash，让面板同步切换左侧导航。
                            if (pathname === '/user') {
                              event.preventDefault()
                              const hash = section.href.slice(section.href.indexOf('#') + 1)
                              if (window.location.hash !== `#${hash}`) window.location.hash = hash
                            }
                          }}
                        >
                          <span className="account-popover-icon" aria-hidden="true">
                            <section.icon size={16} />
                          </span>
                          <span>{section.label}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <div className="account-popover-divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="account-popover-item is-danger"
                    disabled={signingOut}
                    onClick={handleSignOut}
                  >
                    <span className="account-popover-icon" aria-hidden="true">
                      <LogOut size={16} />
                    </span>
                    <span>{signingOut ? messages.saving : messages.signOut}</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="account-actions">
              <Link className="button button-ghost button-sm" href="/login">
                {messages.signIn}
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
