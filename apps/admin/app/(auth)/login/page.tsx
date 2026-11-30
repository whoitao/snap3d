'use client'

import type { SessionView } from '@snap3d/shared'
import { Alert, Button, ConfigProvider, Form, Input, theme as antdTheme } from 'antd'
import { useState } from 'react'

import { AppIcon } from '@/components/app-icon'
import { useAdminPreferences } from '@/components/preferences-provider'
import { ApiError, apiFetch } from '@/lib/api'
import { LOCALE_COOKIE, writeClientPreference } from '@/lib/preferences'

interface LoginFormValues {
  identifier: string
  password: string
}

/** 只接受站内相对路径，避免开放重定向。 */
function resolveNextPath(): string {
  const raw = new URLSearchParams(window.location.search).get('next')
  if (!raw?.startsWith('/') || raw.startsWith('//')) return '/dashboard'

  try {
    const target = new URL(raw, window.location.origin)
    if (target.origin !== window.location.origin || target.pathname.startsWith('/login')) {
      return '/dashboard'
    }
    return `${target.pathname}${target.search}${target.hash}`
  } catch {
    return '/dashboard'
  }
}

export default function LoginPage() {
  const { messages: t } = useAdminPreferences()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleLogin = async (values: LoginFormValues) => {
    if (loading) return

    setError('')
    setLoading(true)

    try {
      const session = await apiFetch<SessionView>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      })

      // 登录后按账号的优先语言重置界面语言，不沿用上一次登录留下的 Cookie。
      writeClientPreference(LOCALE_COOKIE, session.user.preferredLocale)

      // 根布局只在整页加载时读取偏好 Cookie，软跳转会沿用登录页的旧语言。
      window.location.replace(resolveNextPath())
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.loginError)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="admin-login-page" style={{ colorScheme: 'dark' }}>
      <div
        style={{
          position: 'relative',
          zIndex: 1,
          width: '100%',
          maxWidth: 400,
          padding: '0 8px',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div
            style={{
              width: 46,
              height: 46,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 12px',
              borderRadius: 15,
              background: 'linear-gradient(145deg, #38bdf8, #0284c7)',
              boxShadow: '0 12px 30px rgba(2, 132, 199, 0.35)',
              color: '#FFFFFF',
              fontSize: 22,
              fontWeight: 800,
            }}
          >
            S
          </div>
          <h1
            style={{
              color: '#FFFFFF',
              fontSize: 26,
              fontWeight: 700,
              letterSpacing: -0.4,
              margin: 0,
            }}
          >
            Snap3D
          </h1>
          <p style={{ color: 'rgba(236, 238, 240, 0.62)', fontSize: 13, margin: '8px 0 0' }}>
            {t.loginSubtitle}
          </p>
        </div>

        <ConfigProvider
          theme={{
            algorithm: antdTheme.darkAlgorithm,
            token: {
              colorPrimary: '#6DED9D',
              colorPrimaryHover: '#8BF0B6',
              colorPrimaryActive: '#4FD888',
              colorTextLightSolid: '#0A1F14',
              colorText: '#ECEEF0',
              colorTextPlaceholder: 'rgba(236, 238, 240, 0.5)',
              colorIcon: 'rgba(236, 238, 240, 0.6)',
              colorBgContainer: 'rgba(255, 255, 255, 0.06)',
              colorBorder: 'rgba(255, 255, 255, 0.16)',
              borderRadius: 12,
              controlHeight: 36,
              fontSize: 13,
            },
            components: {
              Input: {
                activeBg: 'rgba(255, 255, 255, 0.1)',
                hoverBg: 'rgba(255, 255, 255, 0.08)',
                activeBorderColor: 'rgba(109, 237, 157, 0.8)',
                hoverBorderColor: 'rgba(255, 255, 255, 0.38)',
                activeShadow: '0 0 0 3px rgba(109, 237, 157, 0.16)',
              },
              Button: {
                primaryShadow: '0 10px 26px rgba(109, 237, 157, 0.2)',
              },
            },
          }}
        >
          {error && (
            <Alert
              type="error"
              showIcon
              title={error}
              style={{ marginBottom: 16, background: 'rgba(248, 113, 113, 0.12)' }}
            />
          )}

          <Form<LoginFormValues>
            layout="vertical"
            onFinish={handleLogin}
            requiredMark={false}
            style={{ width: '85%', margin: '0 auto' }}
          >
            <Form.Item
              name="identifier"
              rules={[{ required: true, message: t.identifierRequired }]}
              style={{ marginBottom: 14 }}
            >
              <Input
                size="large"
                prefix={<AppIcon name="user" size={16} />}
                placeholder={t.identifierPlaceholder}
                autoCapitalize="none"
                autoComplete="username"
              />
            </Form.Item>

            <Form.Item
              name="password"
              rules={[{ required: true, message: t.passwordRequired }]}
              style={{ marginBottom: 18 }}
            >
              <Input.Password
                size="large"
                prefix={<AppIcon name="lock" size={16} />}
                placeholder={t.passwordPlaceholder}
                autoComplete="current-password"
              />
            </Form.Item>

            <Form.Item style={{ marginBottom: 0 }}>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                block
                loading={loading}
                style={{ fontWeight: 700 }}
              >
                {loading ? t.loggingIn : t.loginAction}
              </Button>
            </Form.Item>
          </Form>
        </ConfigProvider>

        <p
          style={{
            textAlign: 'center',
            color: 'rgba(236, 238, 240, 0.38)',
            fontSize: 12,
            marginTop: 22,
          }}
        >
          {t.loginFootnote}
        </p>
      </div>
    </div>
  )
}
