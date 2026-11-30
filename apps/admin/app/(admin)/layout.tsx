import { redirect } from 'next/navigation'
import type { ReactNode } from 'react'

import { AdminProfileProvider } from '@/components/admin-profile'
import { AdminShell } from '@/components/admin-shell'
import { getAdminSession } from '@/lib/session'

/**
 * 服务端路由守卫（PRD 7.1）：未认证直接跳登录页，不渲染后台骨架。
 * API 侧还会独立校验会话，形成双重鉴权。
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await getAdminSession()

  if (!admin) {
    redirect('/login')
  }

  return (
    <AdminProfileProvider admin={admin}>
      <AdminShell admin={admin}>{children}</AdminShell>
    </AdminProfileProvider>
  )
}
