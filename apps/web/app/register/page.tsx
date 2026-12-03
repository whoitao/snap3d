'use client'

import type { SessionView } from '@snap3d/shared'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { Toast } from '@/components/toast'
import { ApiError, apiFetch } from '@/lib/api'
import { LOCALE_COOKIE, readClientLocale, writeClientPreference } from '@/lib/preferences'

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

export default function RegisterPage() {
  const { messages } = useWebPreferences()
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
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

    if (password !== confirmPassword) {
      setError(messages.passwordMismatch)
      return
    }

    setLoading(true)

    try {
      const session = await apiFetch<SessionView>('/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email,
          password,
          ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
          preferredLocale: readClientLocale(),
        }),
      })

      writeClientPreference(LOCALE_COOKIE, session.user.preferredLocale)
      window.location.replace(resolveNextPath(nextPath))
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.registerError)
      setLoading(false)
    }
  }

  const loginHref =
    nextPath === '/workspace' ? '/login' : `/login?next=${encodeURIComponent(nextPath)}`

  return (
    <main className="container auth-main">
      <section className="auth-card">
        <h1>{messages.registerTitle}</h1>
        <p className="muted">{messages.registerSubtitle}</p>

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
            <span>{messages.displayNameLabel}</span>
            <input
              type="text"
              name="displayName"
              autoComplete="nickname"
              maxLength={80}
              value={displayName}
              placeholder={messages.displayNamePlaceholder}
              onChange={(event) => setDisplayName(event.target.value)}
            />
          </label>

          <label className="field">
            <span>{messages.passwordLabel}</span>
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              placeholder={messages.passwordPlaceholder}
              onChange={(event) => setPassword(event.target.value)}
            />
            <small className="field-hint">{messages.passwordPolicy}</small>
          </label>

          <label className="field">
            <span>{messages.confirmPasswordLabel}</span>
            <input
              type="password"
              name="confirmPassword"
              autoComplete="new-password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
            />
          </label>

          <button type="submit" className="button button-primary button-block" disabled={loading}>
            {loading ? messages.registering : messages.registerAction}
          </button>
        </form>

        <div className="auth-links">
          <Link href={loginHref}>{messages.haveAccount}</Link>
          <Link href="/">{messages.backHome}</Link>
        </div>
      </section>
    </main>
  )
}
