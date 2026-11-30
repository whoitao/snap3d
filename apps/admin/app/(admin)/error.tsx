'use client'

import { Button, Result } from 'antd'
import { useRouter } from 'next/navigation'

import { useAdminPreferences } from '@/components/preferences-provider'

export default function AdminError({ reset }: { reset: () => void }) {
  const { messages: t } = useAdminPreferences()
  const router = useRouter()

  return (
    <Result
      status="500"
      title={t.errorTitle}
      subTitle={t.errorDesc}
      extra={[
        <Button key="retry" type="primary" onClick={reset}>
          {t.retry}
        </Button>,
        <Button key="home" onClick={() => router.push('/dashboard')}>
          {t.backDashboard}
        </Button>,
      ]}
    />
  )
}
