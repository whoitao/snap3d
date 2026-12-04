'use client'

import type { SessionView } from '@snap3d/shared'
import { Eye, EyeOff } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { AuthShell } from '@/components/auth-shell'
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
  const [remember, setRemember] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
  const [forgotOpen, setForgotOpen] = useState(false)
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
        body: JSON.stringify({ identifier: email, password, remember }),
      })

      writeClientPreference(LOCALE_COOKIE, session.user.preferredLocale)
      window.location.replace(resolveNextPath(nextPath))
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : messages.loginError)
      setLoading(false)
    }
  }

  return (
    <AuthShell mode="login" nextPath={nextPath}>
      {error && (
        <Toast
          message={error}
          tone="error"
          closeLabel={messages.cancel}
          onClose={() => setError('')}
        />
      )}

      <form onSubmit={handleSubmit} className="auth-form">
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
          <div className="auth-password">
            <input
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              required
              value={password}
              placeholder={messages.passwordPlaceholder}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              className="auth-password-toggle"
              aria-label={showPassword ? messages.hidePassword : messages.showPassword}
              aria-pressed={showPassword}
              onClick={() => setShowPassword((visible) => !visible)}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </label>

        <div className="auth-options">
          <label className="auth-checkbox">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            <span>{messages.rememberMe}</span>
          </label>
          <button
            type="button"
            className="auth-text-link"
            aria-expanded={forgotOpen}
            onClick={() => setForgotOpen((open) => !open)}
          >
            {messages.forgotPassword}
          </button>
        </div>

        {forgotOpen && <p className="auth-inline-hint">{messages.forgotPasswordHint}</p>}

        <button
          type="submit"
          className="button button-primary button-block auth-submit"
          disabled={loading}
        >
          {loading ? messages.loggingIn : messages.loginAction}
        </button>

        <p className="auth-guest">
          <Link href="/editor/new?type=appliance">{messages.guestTrial}</Link>
        </p>
      </form>
    </AuthShell>
  )
}
