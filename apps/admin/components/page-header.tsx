'use client'

import { createContext, useContext, useEffect, type ReactNode } from 'react'

interface AdminPageHeaderContextValue {
  setActions: (node: ReactNode) => void
  /** 顶部页头左侧的页签栏节点，列表页用来把页签上提到页头。 */
  setNav: (node: ReactNode) => void
}

export const AdminPageHeaderContext = createContext<AdminPageHeaderContextValue>({
  setActions: () => {},
  setNav: () => {},
})

/** 列表页把「新建」等主操作注入页头右侧；页面卸载时自动清理。 */
export function usePageActions(actions: ReactNode) {
  const { setActions } = useContext(AdminPageHeaderContext)

  useEffect(() => {
    setActions(actions ?? null)
    return () => setActions(null)
  }, [actions, setActions])
}

/** 列表页把页签栏注入页头左侧；页面卸载时自动清理。 */
export function useHeaderNav(nav: ReactNode) {
  const { setNav } = useContext(AdminPageHeaderContext)

  useEffect(() => {
    setNav(nav ?? null)
    return () => setNav(null)
  }, [nav, setNav])
}
