'use client'

import { useEffect, useState, type RefObject } from 'react'

/**
 * rc-table 在 scroll.y 下会给表头补一格滚动条占位。
 * 表体没有实际纵向溢出时这格没有对应滚动条，会让表头比表体宽出滚动条宽度。
 * 返回 true 时给容器加 oc-admin-table--no-vscroll，由 globals.css 移除占位并归零右固定列位移。
 */
export function useNoVerticalScroll<T extends HTMLElement = HTMLElement>(
  wrapperRef: RefObject<T | null>,
  resetKey?: unknown,
): boolean {
  const [noVerticalScroll, setNoVerticalScroll] = useState(false)

  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return

    const body = wrapper.querySelector<HTMLElement>('.ant-table-body')
    if (!body) return

    // 1px 容差吸收亚像素取整，避免临界情况来回切换。
    const sync = () => {
      const next = body.scrollHeight - body.clientHeight <= 1
      setNoVerticalScroll((current) => (current === next ? current : next))
    }

    sync()

    const observer = new ResizeObserver(sync)
    observer.observe(body)
    const content = body.firstElementChild
    if (content instanceof Element) observer.observe(content)

    return () => observer.disconnect()
  }, [wrapperRef, resetKey])

  return noVerticalScroll
}
