'use client'

import { Card, Descriptions, Space, Tag, Typography } from 'antd'

import { useAdminProfile } from '@/components/admin-profile'
import { AppearanceControls } from '@/components/appearance-controls'
import { useAdminPreferences } from '@/components/preferences-provider'

export function SettingsPanel() {
  const { messages: t, locale, themeMode } = useAdminPreferences()
  const admin = useAdminProfile()

  return (
    <div style={{ padding: 24, display: 'grid', gap: 18, maxWidth: 960 }}>
      <Card title={t.settingsAppearanceTitle}>
        <Space orientation="vertical" size={14} style={{ width: '100%' }}>
          <Typography.Text type="secondary">{t.settingsAppearanceHint}</Typography.Text>
          <AppearanceControls />
          <Space size={8} wrap>
            <Tag>{locale}</Tag>
            <Tag>{themeMode}</Tag>
          </Space>
        </Space>
      </Card>

      <Card title={t.settingsAccountTitle}>
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <Typography.Text type="secondary">{t.settingsAccountHint}</Typography.Text>
          <Descriptions column={1} size="small" bordered>
            <Descriptions.Item label={t.userEmailLabel}>{admin.email}</Descriptions.Item>
            <Descriptions.Item label={t.userUsernameLabel}>{admin.username}</Descriptions.Item>
            <Descriptions.Item label={t.userDisplayNameLabel}>
              {admin.displayName}
            </Descriptions.Item>
            <Descriptions.Item label={t.userRoleLabel}>
              {admin.roleName} ({admin.roleCode})
            </Descriptions.Item>
            <Descriptions.Item label={t.rolePermissionsLabel}>
              {admin.permissions.length}
            </Descriptions.Item>
          </Descriptions>
        </Space>
      </Card>

      <Card title={t.settingsSystemTitle}>
        <Space orientation="vertical" size={8}>
          <Typography.Text type="secondary">{t.settingsSystemHint}</Typography.Text>
          <Space size={8} wrap>
            <Tag color="blue">Admin 3000</Tag>
            <Tag color="blue">API 3001</Tag>
            <Tag color="blue">Web 3002</Tag>
          </Space>
        </Space>
      </Card>
    </div>
  )
}
