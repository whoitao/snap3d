'use client'

import type { SessionView } from '@snap3d/shared'
import { Eye, EyeOff } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState } from 'react'

import { AuthShell } from '@/components/auth-shell'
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

/** 1–4 级强度：长度、字母+数字组合、长度 12+、特殊字符。 */
function scorePassword(value: string): number {
  if (!value) return 0
  let score = 0
  if (value.length >= 8) score += 1
  if (/[A-Za-z]/.test(value) && /[0-9]/.test(value)) score += 1
  if (value.length >= 12) score += 1
  if (/[^A-Za-z0-9]/.test(value)) score += 1
  return Math.min(4, Math.max(1, score))
}

export default function RegisterPage() {
  const { messages } = useWebPreferences()
  const [email, setEmail] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [nextPath, setNextPath] = useState('/workspace')

  useEffect(() => {
    setNextPath(resolveNextPath())
  }, [])

  const strength = scorePassword(password)
  const strengthLabel =
    strength === 0
      ? ''
      : [
          messages.passwordStrengthWeak,
          messages.passwordStrengthMedium,
          messages.passwordStrengthStrong,
          messages.passwordStrengthGreat,
        ][strength - 1]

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

  return (
    <AuthShell mode="register" nextPath={nextPath}>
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
          <div className="auth-password">
            <input
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="new-password"
              required
              minLength={8}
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
          {strength > 0 && (
            <span className="auth-strength" data-score={strength}>
              <span className="auth-strength-bars" aria-hidden="true">
                {[1, 2, 3, 4].map((level) => (
                  <span
                    key={level}
                    className={level <= strength ? 'auth-strength-bar is-on' : 'auth-strength-bar'}
                  />
                ))}
              </span>
              <span className="auth-strength-label">{strengthLabel}</span>
            </span>
          )}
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

        <button
          type="submit"
          className="button button-primary button-block auth-submit"
          disabled={loading}
        >
          {loading ? messages.registering : messages.registerAction}
        </button>

        <p className="auth-guest">
          <Link href="/editor/new?type=appliance">{messages.guestTrial}</Link>
        </p>
      </form>
    </AuthShell>
  )
}
