'use client'

import type { SessionUser } from '@snap3d/shared'
import { createContext, useContext, type ReactNode } from 'react'

const AdminProfileContext = createContext<SessionUser | null>(null)

export function AdminProfileProvider({
  admin,
  children,
}: {
  admin: SessionUser
  children: ReactNode
}) {
  return <AdminProfileContext.Provider value={admin}>{children}</AdminProfileContext.Provider>
}

/** 当前登录管理员；仅可在 (admin) 布局内使用。 */
export function useAdminProfile(): SessionUser {
  const admin = useContext(AdminProfileContext)
  if (!admin) throw new Error('useAdminProfile must be used within AdminProfileProvider')
  return admin
}
