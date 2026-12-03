'use client'

import {
  createElement,
  useEffect,
  useRef,
  useState,
  type MouseEventHandler,
  type RefObject,
} from 'react'

/** 仅在文本实际溢出时返回 title，未截断时不弹提示。 */
export function useTruncatedTitle<T extends HTMLElement>(
  text: string,
): {
  ref: RefObject<T | null>
  title: string | undefined
} {
  const ref = useRef<T | null>(null)
  const [truncated, setTruncated] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!element) return

    const measure = () => setTruncated(element.scrollWidth > element.clientWidth + 1)
    measure()

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [text])

  return { ref, title: truncated ? text : undefined }
}

export function TruncatedText({
  text,
  className,
  as = 'span',
  onDoubleClick,
}: {
  text: string
  className?: string
  as?: 'span' | 'strong' | 'small' | 'h2'
  onDoubleClick?: MouseEventHandler<HTMLElement>
}) {
  const { ref, title } = useTruncatedTitle<HTMLElement>(text)

  return createElement(as, { ref, className, title, onDoubleClick }, text)
}
