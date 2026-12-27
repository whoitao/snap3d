'use client'

import {
  LOCALE_LABELS,
  type LanguageView,
  type PublicProjectType,
  type SessionUser,
  type SessionView,
} from '@snap3d/shared'
import { Lock, Palette, User, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { AppearanceControls } from '@/components/appearance-controls'
import { FieldHelp } from '@/components/field-help'
import { useWebPreferences } from '@/components/preferences-provider'
import { SelectField } from '@/components/select-field'
import { Toast } from '@/components/toast'
import { ApiError, apiFetch, cachedFetch } from '@/lib/api'
import { AvatarUploadValidationError, uploadAvatar } from '@/lib/avatar-upload'
import {
  DEFAULT_PROJECT_TYPE_COOKIE,
  readClientCookie,
  writeClientPreference,
} from '@/lib/preferences'
import { storageUrl } from '@/lib/storage'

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
  const [avatarUploading, setAvatarUploading] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement>(null)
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
    let cancelled = false

    // 语言 + 项目类型合并为一次 bootstrap 请求。
    void cachedFetch<{ languages: LanguageView[]; projectTypes: PublicProjectType[] }>(
      '/v1/meta/bootstrap',
      300_000,
    )
      .then((data) => {
        if (cancelled) return
        const options = data.languages
          .filter((language) => language.isEnabled)
          .map((language) => ({ value: language.code, label: language.nativeName }))
        if (options.length > 0) setLanguages(options)

        setTypes(data.projectTypes)
        const preferred = readClientCookie(DEFAULT_PROJECT_TYPE_COOKIE)
        setDefaultType(data.projectTypes.find((item) => item.id === preferred)?.id ?? '')
      })
      .catch(() => {
        // 加载失败时保留内置语言兜底，且不阻断设置页其他能力。
      })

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

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || avatarUploading) return

    setProfileError('')
    setProfileNotice('')
    setAvatarUploading(true)

    try {
      const result = await uploadAvatar(file)
      setAvatarUrl(result.path)
    } catch (caught) {
      if (caught instanceof AvatarUploadValidationError) {
        setProfileError(messages.avatarUploadInvalid)
      } else {
        setProfileError(caught instanceof ApiError ? caught.message : messages.avatarUploadFailed)
      }
    } finally {
      setAvatarUploading(false)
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

  const toast = profileError
    ? { tone: 'error' as const, message: profileError, close: () => setProfileError('') }
    : passwordError
      ? { tone: 'error' as const, message: passwordError, close: () => setPasswordError('') }
      : profileNotice
        ? { tone: 'success' as const, message: profileNotice, close: () => setProfileNotice('') }
        : passwordNotice
          ? {
              tone: 'success' as const,
              message: passwordNotice,
              close: () => setPasswordNotice(''),
            }
          : preferenceNotice
            ? {
                tone: 'success' as const,
                message: preferenceNotice,
                close: () => setPreferenceNotice(''),
              }
            : null

  const avatarSrc = storageUrl(avatarUrl)

  return (
    <div className="settings">
      {toast && (
        <Toast
          message={toast.message}
          tone={toast.tone}
          closeLabel={messages.cancel}
          onClose={toast.close}
        />
      )}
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
              <form className="form" onSubmit={saveProfile}>
                <div className="settings-form-grid">
                  <div className="field settings-form-avatar">
                    <span className="field-label-row">
                      {messages.avatarUrlLabel}
                      <FieldHelp text={messages.avatarUploadHint} />
                    </span>
                    <div className="avatar-field">
                      <span className="avatar-preview" aria-hidden="true">
                        {avatarSrc ? (
                          <img src={avatarSrc} alt="" />
                        ) : (
                          displayName.trim().slice(0, 1).toUpperCase() || '?'
                        )}
                      </span>
                      <div className="avatar-actions">
                        <button
                          type="button"
                          className="button button-ghost"
                          disabled={avatarUploading}
                          onClick={() => avatarInputRef.current?.click()}
                        >
                          {avatarUploading ? `${messages.avatarUpload}…` : messages.avatarUpload}
                        </button>
                        {avatarUrl && (
                          <button
                            type="button"
                            className="button button-ghost danger"
                            disabled={avatarUploading}
                            onClick={() => setAvatarUrl('')}
                          >
                            {messages.avatarRemove}
                          </button>
                        )}
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          hidden
                          onChange={handleAvatarChange}
                        />
                      </div>
                    </div>
                  </div>

                  <label className="field">
                    <span>{messages.displayNameLabel}</span>
                    <input
                      value={displayName}
                      required
                      maxLength={80}
                      onChange={(event) => setDisplayName(event.target.value)}
                    />
                  </label>

                  <div className="field">
                    <span>{messages.preferredLocaleLabel}</span>
                    <SelectField
                      ariaLabel={messages.preferredLocaleLabel}
                      value={preferredLocale}
                      onChange={setPreferredLocale}
                      options={languages}
                    />
                  </div>
                </div>

                <button type="submit" className="button button-primary" disabled={profileSaving}>
                  {profileSaving ? messages.saving : messages.saveProfile}
                </button>
              </form>
            </section>
          )}

          {section === 'password' && (
            <section className="panel">
              <form className="form" onSubmit={changePassword}>
                <div className="settings-form-grid">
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

                  <div className="field">
                    <span className="field-label-row">
                      {messages.newPasswordLabel}
                      <FieldHelp text={messages.passwordPolicy} />
                    </span>
                    <input
                      type="password"
                      aria-label={messages.newPasswordLabel}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                    />
                  </div>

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
                </div>

                <button type="submit" className="button button-primary" disabled={passwordSaving}>
                  {passwordSaving ? messages.saving : messages.changePassword}
                </button>
              </form>
            </section>
          )}

          {section === 'appearance' && (
            <section className="panel">
              <div className="settings-form-grid">
                <AppearanceControls variant="panel" />

                <div className="field">
                  <span className="field-label-row">
                    {messages.defaultProjectTypeLabel}
                    <FieldHelp text={messages.defaultProjectTypeHint} />
                  </span>
                  <SelectField
                    ariaLabel={messages.defaultProjectTypeLabel}
                    value={defaultType}
                    onChange={saveDefaultType}
                    options={[
                      { value: '', label: messages.projectTypePlaceholder },
                      ...types.map((type) => ({ value: type.id, label: type.name })),
                    ]}
                  />
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}
