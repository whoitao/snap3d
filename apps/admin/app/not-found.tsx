'use client'

import { Button, Result } from 'antd'
import Link from 'next/link'

import { useAdminPreferences } from '@/components/preferences-provider'

export default function NotFound() {
  const { messages: t } = useAdminPreferences()

  return (
    <Result
      status="404"
      title={t.notFoundTitle}
      subTitle={t.notFoundDesc}
      extra={
        <Link href="/dashboard">
          <Button type="primary">{t.backDashboard}</Button>
        </Link>
      }
    />
  )
}
