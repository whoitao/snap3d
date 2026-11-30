'use client'

import { ADMIN_PAGES } from '@snap3d/shared'
import { Alert, Button, Card, Empty, Space, Typography } from 'antd'
import { useRouter } from 'next/navigation'

import { AppIcon, type AppIconName } from '@/components/app-icon'
import { useAdminPreferences } from '@/components/preferences-provider'

export function FoundationPage({ pageKey }: { pageKey: string }) {
  const router = useRouter()
  const { messages: t } = useAdminPreferences()
  const page = ADMIN_PAGES.find((entry) => entry.key === pageKey)

  if (!page) return null

  return (
    <div style={{ padding: 24, display: 'grid', gap: 18 }}>
      <Space orientation="vertical" size={6}>
        <Typography.Title level={3} style={{ margin: 0 }}>
          {t[page.titleKey]}
        </Typography.Title>
        <Typography.Text type="secondary">{t[page.descriptionKey]}</Typography.Text>
      </Space>

      <Alert
        type="warning"
        showIcon
        title={t.modulePendingTitle}
        description={t.modulePendingDesc}
      />

      <Card>
        <Empty
          image={<AppIcon name={page.icon as AppIconName} size={48} />}
          description={
            <Space orientation="vertical" size={4}>
              <Typography.Text strong>{t.modulePendingTitle}</Typography.Text>
              <Typography.Text type="secondary">{t.modulePendingDesc}</Typography.Text>
            </Space>
          }
        >
          <Button type="primary" onClick={() => router.push('/dashboard')}>
            {t.navDashboard}
          </Button>
        </Empty>
      </Card>
    </div>
  )
}
