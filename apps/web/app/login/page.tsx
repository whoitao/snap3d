'use client'

import type { SessionView } from '@snap3d/shared'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { Toast } from '@/components/toast'
import { ApiError, apiFetch } from '@/lib/api'
import { LOCALE_COOKIE, writeClientPreference } from '@/lib/preferences'

/** 只接受站内相对路径，避免开放重定向。 */
function resolveNextPath(fallback = '/workspace'): string {
  const raw = new URLSearchParams(window.location.search).get('next')
  if (!raw?.startsWith('/') || raw.startsWith('//')) return fallback

  try {
    const target = new URL(raw, window.location.origin)
    if (target.origin !== window.location.origin) return fallback
    if (target.pathname === '/login' || target.pathname === '/register') return fallback
    return `${target.pathname}${target.search}${target.hash}`
  } catch {
    return fallback
  }
}

export default function LoginPage() {
  const { messages } = useWebPreferences()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [nextPath, setNextPath] = useState('/workspace')

  useEffect(() => {
    setNextPath(resolveNextPath())
  }, [])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading) return

    setError('')
    setLoading(true)

    try {
      const session = await apiFetch<SessionView>('/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: email, password }),
      })

      writeClientPreference(LOCALE_COOKIE, session.user.preferredLocale)
      window.location.replace(resolveNextPath(nextPath))
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.loginError)
      setLoading(false)
    }
  }

  const registerHref =
    nextPath === '/workspace' ? '/register' : `/register?next=${encodeURIComponent(nextPath)}`

  return (
    <main className="container auth-main">
      <section className="auth-card">
        <h1>{messages.loginTitle}</h1>
        <p className="muted">{messages.loginSubtitle}</p>

        {error && (
          <Toast
            message={error}
            tone="error"
            closeLabel={messages.cancel}
            onClose={() => setError('')}
          />
        )}

        <form onSubmit={handleSubmit} className="form">
          <label className="field">
            <span>{messages.emailLabel}</span>
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              placeholder={messages.emailPlaceholder}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>

          <label className="field">
            <span>{messages.passwordLabel}</span>
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              placeholder={messages.passwordPlaceholder}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>

          <button type="submit" className="button button-primary button-block" disabled={loading}>
            {loading ? messages.loggingIn : messages.loginAction}
          </button>
        </form>

        <div className="auth-links">
          <Link href={registerHref}>{messages.noAccount}</Link>
          <Link href="/">{messages.backHome}</Link>
        </div>
      </section>
    </main>
  )
}
