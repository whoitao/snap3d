import { useEffect, type ReactNode } from 'react'

export type TabActionRegister = (key: string, node: ReactNode) => void

/**
 * 列表页把「新增」等操作按钮注册到页签栏右侧。
 * 按钮变化或组件卸载时同步更新/清理，避免页签切换后残留。
 */
export function useTabAction(
  register: TabActionRegister | undefined,
  key: string,
  node: ReactNode,
) {
  useEffect(() => {
    register?.(key, node)
    return () => register?.(key, null)
  }, [register, key, node])
}
