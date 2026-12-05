'use client'

import { useEffect, useRef, useState } from 'react'

import type { DocsUnit } from '@/lib/docs'

interface DocsTocProps {
  units: DocsUnit[]
  title: string
  ariaLabel: string
}

export function DocsToc({ units, title, ariaLabel }: DocsTocProps) {
  const navRef = useRef<HTMLElement>(null)
  const [activeId, setActiveId] = useState('')

  useEffect(() => {
    const scroller = document.querySelector<HTMLElement>('.main-content')
    const elements = units
      .flatMap((unit) => unit.chapters)
      .map((chapter) => ({ id: chapter.id, element: document.getElementById(chapter.id) }))
      .filter((item): item is { id: string; element: HTMLElement } => item.element !== null)

    if (elements.length === 0) return

    let frame = 0
    const update = () => {
      frame = 0
      const containerTop = scroller?.getBoundingClientRect().top ?? 0
      let current = elements[0].id
      for (const item of elements) {
        if (item.element.getBoundingClientRect().top - containerTop <= 72) {
          current = item.id
        } else {
          break
        }
      }
      if (scroller && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) {
        current = elements[elements.length - 1].id
      }
      setActiveId(current)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }

    const scrollTarget: HTMLElement | Window = scroller ?? window
    scrollTarget.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    update()

    return () => {
      if (frame) cancelAnimationFrame(frame)
      scrollTarget.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [units])

  useEffect(() => {
    const openAll = () => {
      navRef.current?.querySelectorAll('details').forEach((details) => {
        details.open = true
      })
    }
    window.addEventListener('beforeprint', openAll)
    return () => window.removeEventListener('beforeprint', openAll)
  }, [])

  // 侧栏内部滚动：保证当前章节始终可见。
  useEffect(() => {
    if (!activeId) return
    const nav = navRef.current
    const link = nav?.querySelector<HTMLElement>(`a[href="#${activeId}"]`)
    if (!nav || !link) return

    const navRect = nav.getBoundingClientRect()
    const linkRect = link.getBoundingClientRect()
    const margin = 12
    if (linkRect.top < navRect.top + margin) {
      nav.scrollTop -= navRect.top + margin - linkRect.top
    } else if (linkRect.bottom > navRect.bottom - margin) {
      nav.scrollTop += linkRect.bottom - (navRect.bottom - margin)
    }
  }, [activeId])

  return (
    <nav className="docs-toc" aria-label={ariaLabel} ref={navRef}>
      <p className="docs-toc-title">{title}</p>
      {units.map((unit) => (
        <details key={unit.id} open>
          <summary>{unit.label}</summary>
          <ol className="docs-toc-list">
            {unit.chapters.map((chapter) => (
              <li key={chapter.id}>
                <a
                  href={`#${chapter.id}`}
                  className={activeId === chapter.id ? 'is-current' : undefined}
                  aria-current={activeId === chapter.id ? 'location' : undefined}
                  onClick={() => setActiveId(chapter.id)}
                >
                  {chapter.label}
                </a>
              </li>
            ))}
          </ol>
        </details>
      ))}
    </nav>
  )
}
