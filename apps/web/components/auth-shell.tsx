'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'

import { AuthVisual } from '@/components/auth-visual'
import { SiteFooter } from '@/components/site-footer'
import { useWebPreferences } from '@/components/preferences-provider'

export type AuthMode = 'login' | 'register'

interface AuthShellProps {
  mode: AuthMode
  nextPath: string
  children: ReactNode
}

function withNext(path: string, nextPath: string): string {
  return nextPath === '/workspace' ? path : `${path}?next=${encodeURIComponent(nextPath)}`
}

/** 登录与注册共用的分栏外壳：左侧 3D 线稿，右侧表单卡片，底部版权栏。 */
export function AuthShell({ mode, nextPath, children }: AuthShellProps) {
  const { messages } = useWebPreferences()

  return (
    <main className="auth-page">
      <div className="auth-stage">
        <AuthVisual />

        <section className="auth-panel">
          <div className="auth-switch">
            <Link
              href={withNext('/login', nextPath)}
              className={mode === 'login' ? 'auth-tab is-active' : 'auth-tab'}
              aria-current={mode === 'login' ? 'page' : undefined}
            >
              {messages.loginAction}
            </Link>
            <Link
              href={withNext('/register', nextPath)}
              className={mode === 'register' ? 'auth-tab is-active' : 'auth-tab'}
              aria-current={mode === 'register' ? 'page' : undefined}
            >
              {messages.registerAction}
            </Link>
          </div>

          {children}
        </section>
      </div>

      <SiteFooter messages={messages} />
    </main>
  )
}
