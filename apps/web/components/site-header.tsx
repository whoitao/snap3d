'use client'

import type { SessionUser } from '@snap3d/shared'
import { ClipboardList, Lock, LogOut, Palette, User, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'

import { AppearanceControls } from '@/components/appearance-controls'
import { useWebPreferences } from '@/components/preferences-provider'
import { apiFetch } from '@/lib/api'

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
  { id: 'profile', href: '/settings#profile', icon: User, label: messages.profileTitle },
  { id: 'password', href: '/settings#password', icon: Lock, label: messages.passwordTitle },
  {
    id: 'appearance',
    href: '/settings#appearance',
    icon: Palette,
    label: messages.appearanceTitle,
  },
  { id: 'account', href: '/settings#account', icon: ClipboardList, label: messages.accountTitle },
]

export function SiteHeader({ user }: SiteHeaderProps) {
  const { messages } = useWebPreferences()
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
      await apiFetch('/api/v1/auth/logout', { method: 'POST' })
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

  const navLink = (href: string, label: string) => (
    <Link href={href} className={pathname === href ? 'nav-link is-active' : 'nav-link'}>
      {label}
    </Link>
  )

  const sections = ACCOUNT_MENU_SECTIONS(messages)

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Link href="/" className="brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>{messages.appName}</span>
        </Link>

        <nav className="site-nav">{user && navLink('/workspace', messages.navWorkspace)}</nav>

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
                  {user.displayName.slice(0, 1).toUpperCase()}
                </span>
                <span className="account-display">{user.displayName}</span>
                <span className="account-caret" aria-hidden="true">
                  ▾
                </span>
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
                    <span>{user.email}</span>
                  </div>
                  <ul className="account-popover-list">
                    {sections.map((section) => (
                      <li key={section.id} role="none">
                        <Link
                          href={section.href}
                          role="menuitem"
                          className="account-popover-item"
                          onClick={() => setMenuOpen(false)}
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
              <Link className="button button-primary button-sm" href="/register">
                {messages.signUp}
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
