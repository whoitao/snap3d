'use client'

import {
  LOCALE_LABELS,
  type LanguageView,
  type PublicProjectType,
  type SessionUser,
  type SessionView,
} from '@snap3d/shared'
import { Lock, Palette, User, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'

import { AppearanceControls } from '@/components/appearance-controls'
import { useWebPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'
import {
  DEFAULT_PROJECT_TYPE_COOKIE,
  readClientCookie,
  writeClientPreference,
} from '@/lib/preferences'

interface UserPanelProps {
  user: SessionUser
}

type SectionId = 'profile' | 'password' | 'appearance'

interface SectionDef {
  id: SectionId
  icon: LucideIcon
}

interface LanguageOption {
  value: string
  label: string
}

const FALLBACK_LANGUAGES: LanguageOption[] = Object.entries(LOCALE_LABELS).map(
  ([value, label]) => ({ value, label }),
)

const SECTIONS: SectionDef[] = [
  { id: 'profile', icon: User },
  { id: 'password', icon: Lock },
  { id: 'appearance', icon: Palette },
]

function readHash(): SectionId {
  if (typeof window === 'undefined') return 'profile'
  const raw = window.location.hash.replace('#', '') as SectionId
  return SECTIONS.some((s) => s.id === raw) ? raw : 'profile'
}

export function UserPanel({ user }: UserPanelProps) {
  const { messages, setLocale } = useWebPreferences()

  const [section, setSection] = useState<SectionId>('profile')

  const [displayName, setDisplayName] = useState(user.displayName)
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl ?? '')
  const [preferredLocale, setPreferredLocale] = useState(user.preferredLocale)
  const [languages, setLanguages] = useState<LanguageOption[]>(FALLBACK_LANGUAGES)
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [profileNotice, setProfileNotice] = useState('')

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [passwordNotice, setPasswordNotice] = useState('')

  const [types, setTypes] = useState<PublicProjectType[]>([])
  const [defaultType, setDefaultType] = useState('')
  const [preferenceNotice, setPreferenceNotice] = useState('')

  useEffect(() => {
    setSection(readHash())
    const handler = () => setSection(readHash())
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  }, [])

  const navigate = (id: SectionId) => {
    if (window.location.hash !== `#${id}`) {
      window.location.hash = id
    }
    setSection(id)
  }

  useEffect(() => {
    let active = true

    void apiFetch<{ items: LanguageView[] }>('/v1/languages')
      .then((data) => {
        if (!active) return
        const options = data.items
          .filter((language) => language.isEnabled)
          .map((language) => ({ value: language.code, label: language.nativeName }))
        if (options.length > 0) setLanguages(options)
      })
      .catch(() => {
        // 加载失败时保留内置语言兜底选项。
      })

    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    void (async () => {
      try {
        const data = await apiFetch<{ items: PublicProjectType[] }>('/v1/project-types')
        if (cancelled) return

        setTypes(data.items)
        const preferred = readClientCookie(DEFAULT_PROJECT_TYPE_COOKIE)
        setDefaultType(data.items.find((item) => item.id === preferred)?.id ?? '')
      } catch {
        // 项目类型读取失败不阻断设置页其他能力。
      }
    })()

    return () => {
      cancelled = true
    }
  }, [])

  const saveProfile = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (profileSaving) return

    setProfileSaving(true)
    setProfileError('')
    setProfileNotice('')

    try {
      const session = await apiFetch<SessionView>('/v1/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          displayName: displayName.trim(),
          avatarUrl: avatarUrl.trim() || null,
          preferredLocale,
        }),
      })

      setProfileNotice(messages.profileSaved)
      if (session.user.preferredLocale !== preferredLocale) {
        setLocale(session.user.preferredLocale)
      }
    } catch (caught) {
      setProfileError(caught instanceof ApiError ? caught.message : messages.requestFailed)
    } finally {
      setProfileSaving(false)
    }
  }

  const changePassword = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (passwordSaving) return

    setPasswordError('')
    setPasswordNotice('')

    if (newPassword !== confirmPassword) {
      setPasswordError(messages.passwordMismatch)
      return
    }

    setPasswordSaving(true)

    try {
      await apiFetch<null>('/v1/auth/password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      })

      setPasswordNotice(messages.passwordChanged)
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (caught) {
      const error = caught instanceof ApiError ? caught : null
      setPasswordError(error?.fields?.currentPassword ?? error?.message ?? messages.requestFailed)
    } finally {
      setPasswordSaving(false)
    }
  }

  const saveDefaultType = (value: string) => {
    setDefaultType(value)
    writeClientPreference(DEFAULT_PROJECT_TYPE_COOKIE, value)
    setPreferenceNotice(messages.preferencesSaved)
  }

  const sectionTitle: Record<SectionId, string> = {
    profile: messages.profileTitle,
    password: messages.passwordTitle,
    appearance: messages.appearanceTitle,
  }

  return (
    <div className="settings">
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={section === s.id ? 'settings-nav-item is-active' : 'settings-nav-item'}
              onClick={() => navigate(s.id)}
            >
              <span className="settings-nav-icon" aria-hidden="true">
                <s.icon size={16} />
              </span>
              <span>{sectionTitle[s.id]}</span>
            </button>
          ))}
        </nav>

        <div className="settings-content">
          {section === 'profile' && (
            <section className="panel">
              <h2>{messages.profileTitle}</h2>
              <p className="muted">{messages.profileHint}</p>

              {profileError && (
                <div className="alert alert-error" role="alert">
                  {profileError}
                </div>
              )}
              {profileNotice && (
                <div className="alert alert-success" role="status">
                  {profileNotice}
                </div>
              )}

              <form className="form" onSubmit={saveProfile}>
                <label className="field">
                  <span>{messages.displayNameLabel}</span>
                  <input
                    value={displayName}
                    required
                    maxLength={80}
                    onChange={(event) => setDisplayName(event.target.value)}
                  />
                </label>

                <label className="field">
                  <span>{messages.avatarUrlLabel}</span>
                  <input
                    type="url"
                    value={avatarUrl}
                    placeholder={messages.avatarUrlPlaceholder}
                    onChange={(event) => setAvatarUrl(event.target.value)}
                  />
                </label>

                <label className="field">
                  <span>{messages.preferredLocaleLabel}</span>
                  <select
                    value={preferredLocale}
                    onChange={(event) => setPreferredLocale(event.target.value)}
                  >
                    {languages.map((language) => (
                      <option value={language.value} key={language.value}>
                        {language.label}
                      </option>
                    ))}
                  </select>
                </label>

                <button type="submit" className="button button-primary" disabled={profileSaving}>
                  {profileSaving ? messages.saving : messages.saveProfile}
                </button>
              </form>
            </section>
          )}

          {section === 'password' && (
            <section className="panel">
              <h2>{messages.passwordTitle}</h2>
              <p className="muted">{messages.passwordHint}</p>

              {passwordError && (
                <div className="alert alert-error" role="alert">
                  {passwordError}
                </div>
              )}
              {passwordNotice && (
                <div className="alert alert-success" role="status">
                  {passwordNotice}
                </div>
              )}

              <form className="form" onSubmit={changePassword}>
                <label className="field">
                  <span>{messages.currentPasswordLabel}</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={currentPassword}
                    onChange={(event) => setCurrentPassword(event.target.value)}
                  />
                </label>

                <label className="field">
                  <span>{messages.newPasswordLabel}</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                  <small className="field-hint">{messages.passwordPolicy}</small>
                </label>

                <label className="field">
                  <span>{messages.confirmPasswordLabel}</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </label>

                <button type="submit" className="button button-primary" disabled={passwordSaving}>
                  {passwordSaving ? messages.saving : messages.changePassword}
                </button>
              </form>
            </section>
          )}

          {section === 'appearance' && (
            <section className="panel">
              <h2>{messages.appearanceTitle}</h2>
              <p className="muted">{messages.appearanceHint}</p>
              <AppearanceControls variant="panel" />

              <label className="field">
                <span>{messages.defaultProjectTypeLabel}</span>
                <select
                  value={defaultType}
                  onChange={(event) => saveDefaultType(event.target.value)}
                >
                  <option value="">{messages.projectTypePlaceholder}</option>
                  {types.map((type) => (
                    <option value={type.id} key={type.id}>
                      {type.name}
                    </option>
                  ))}
                </select>
                <small className="field-hint">{messages.defaultProjectTypeHint}</small>
              </label>

              {preferenceNotice && (
                <div className="alert alert-success" role="status">
                  {preferenceNotice}
                </div>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
