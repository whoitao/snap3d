'use client'

import { createContext, useContext, useEffect, type ReactNode } from 'react'

interface AdminPageHeaderContextValue {
  setActions: (node: ReactNode) => void
}

export const AdminPageHeaderContext = createContext<AdminPageHeaderContextValue>({
  setActions: () => {},
})

/** 列表页把「新建」等主操作注入页头右侧；页面卸载时自动清理。 */
export function usePageActions(actions: ReactNode) {
  const { setActions } = useContext(AdminPageHeaderContext)

  useEffect(() => {
    setActions(actions ?? null)
    return () => setActions(null)
  }, [actions, setActions])
}
