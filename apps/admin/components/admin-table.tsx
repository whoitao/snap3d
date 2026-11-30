'use client'

import { Table, type TableProps } from 'antd'
import { useEffect, useRef, useState } from 'react'

import { TABLE_SCROLL_X } from '@/components/table-actions'
import { useNoVerticalScroll } from '@/components/use-no-vertical-scroll'

const MIN_BODY_HEIGHT = 220
const BOTTOM_GAP = 1

/**
 * 列表页统一表格：在表格内部建立纵向滚动容器（antd scroll.y），
 * 表头由 rc-table 拆到独立 header 表，滚动正文时保持吸顶。
 * 容器高度按 Content 可视高度实测，页头（56px）在 Content 之外，不会被遮挡。
 */
export function AdminTable<RecordType extends object>({
  scroll,
  ...props
}: TableProps<RecordType>) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [bodyHeight, setBodyHeight] = useState<number>()
  const noVerticalScroll = useNoVerticalScroll(wrapperRef, bodyHeight)

  useEffect(() => {
    const measure = () => {
      const wrapper = wrapperRef.current
      if (!wrapper) return

      const scroller = wrapper.closest('.ant-layout-content')
      const wrapperRect = wrapper.getBoundingClientRect()
      const header = wrapper.querySelector('.ant-table-header')
      const headerHeight = header instanceof HTMLElement ? header.getBoundingClientRect().height : 0

      // 分页器在表格下方，先扣掉它的高度，避免表体把分页挤出可视区。
      const pagination = wrapper.querySelector('.ant-table-pagination')
      let paginationHeight = 0
      if (pagination instanceof HTMLElement) {
        const style = getComputedStyle(pagination)
        paginationHeight =
          pagination.offsetHeight +
          (Number.parseFloat(style.marginTop) || 0) +
          (Number.parseFloat(style.marginBottom) || 0)
      }

      // scroll.y 只约束表体，需要从内容区剩余高度里再扣掉固定表头与 1px 收边。
      const available =
        scroller instanceof HTMLElement
          ? scroller.clientHeight -
            (wrapperRect.top - scroller.getBoundingClientRect().top + scroller.scrollTop) -
            headerHeight -
            paginationHeight -
            BOTTOM_GAP
          : window.innerHeight - wrapperRect.top - headerHeight - paginationHeight - BOTTOM_GAP

      const next = Math.max(MIN_BODY_HEIGHT, Math.floor(available))
      setBodyHeight((current) => (current === next ? current : next))
    }

    measure()

    const observer = new ResizeObserver(measure)
    if (wrapperRef.current) observer.observe(wrapperRef.current)
    window.addEventListener('resize', measure)

    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  return (
    <div
      ref={wrapperRef}
      className={`oc-admin-table${noVerticalScroll ? ' oc-admin-table--no-vscroll' : ''}`}
    >
      <Table<RecordType>
        {...props}
        scroll={{ x: TABLE_SCROLL_X, ...scroll, y: scroll?.y ?? bodyHeight }}
      />
    </div>
  )
}
