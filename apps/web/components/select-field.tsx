'use client'

import { Check, ChevronDown } from 'lucide-react'
import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'

import { TruncatedText } from '@/components/truncated-text'

export interface SelectOption {
  value: string
  label: string
  /** 缩进层级：父级下拉按层级展示时使用。 */
  depth?: number
  /** 缩略色块背景（CSS background），用于环境等带预览的选项。 */
  preview?: string
  /** 树状下拉中的分组标题：只用于展示层级，不可选择。 */
  header?: boolean
}

interface SelectFieldProps {
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  ariaLabel?: string
  disabled?: boolean
  className?: string
  /** 无选中项时触发器显示的占位文案。 */
  placeholder?: string
}

/**
 * 自定义下拉框：选项面板固定定位在触发按钮下方，
 * 避免原生 select 弹层覆盖在控件本身之上。
 */
export function SelectField({
  value,
  options,
  onChange,
  ariaLabel,
  disabled,
  className,
  placeholder,
}: SelectFieldProps) {
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({})
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLUListElement>(null)
  const baseId = useId()

  const selectableIndexes = options.flatMap((option, index) => (option.header ? [] : [index]))
  const selectedIndex = options.findIndex((option) => !option.header && option.value === value)
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined

  const moveActive = (step: 1 | -1) => {
    if (selectableIndexes.length === 0) return
    const currentPosition = selectableIndexes.indexOf(activeIndex)
    const nextPosition =
      currentPosition < 0
        ? step > 0
          ? 0
          : selectableIndexes.length - 1
        : (currentPosition + step + selectableIndexes.length) % selectableIndexes.length
    setActiveIndex(selectableIndexes[nextPosition]!)
  }

  const openMenu = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (!rect) return
    setMenuStyle({ top: rect.bottom + 6, left: rect.left, minWidth: rect.width })
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : (selectableIndexes[0] ?? -1))
    setOpen(true)
  }

  const choose = (nextValue: string) => {
    onChange(nextValue)
    setOpen(false)
    triggerRef.current?.focus()
  }

  // 菜单渲染后校正左右溢出与上下空间。
  useLayoutEffect(() => {
    if (!open) return
    const trigger = triggerRef.current
    const menu = menuRef.current
    if (!trigger || !menu) return

    const triggerRect = trigger.getBoundingClientRect()
    const menuRect = menu.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight

    const left = Math.max(8, Math.min(triggerRect.left, viewportWidth - menuRect.width - 8))
    const fitsBelow = triggerRect.bottom + 6 + menuRect.height <= viewportHeight - 8
    const top = fitsBelow
      ? triggerRect.bottom + 6
      : Math.max(8, triggerRect.top - menuRect.height - 6)

    if (left !== triggerRect.left || top !== triggerRect.bottom + 6) {
      setMenuStyle((style) => ({ ...style, left, top }))
    }
  }, [open])

  useEffect(() => {
    if (!open) return

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      triggerRef.current?.focus()
    }
    const close = () => setOpen(false)
    // 菜单自身滚动不关闭下拉；页面其他区域滚动时才关闭。
    const onScroll = (event: Event) => {
      if (menuRef.current?.contains(event.target as Node)) return
      close()
    }

    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (selectableIndexes.length === 0) return

    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) {
        event.preventDefault()
        openMenu()
      }
      return
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveActive(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveActive(-1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(selectableIndexes[0] ?? -1)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(selectableIndexes[selectableIndexes.length - 1] ?? -1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const option = options[activeIndex]
      if (option && !option.header) choose(option.value)
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div className={className ? `select-field ${className}` : 'select-field'}>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        className="select-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${baseId}-listbox`}
        aria-activedescendant={
          open && activeIndex >= 0 ? `${baseId}-option-${activeIndex}` : undefined
        }
        aria-label={ariaLabel}
        disabled={disabled || selectableIndexes.length === 0}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={handleKeyDown}
      >
        <TruncatedText
          className="select-trigger-label"
          text={selected?.label ?? placeholder ?? ''}
        />
        <ChevronDown size={14} className="select-chevron" aria-hidden="true" />
      </button>

      {open && (
        <ul
          ref={menuRef}
          id={`${baseId}-listbox`}
          className="select-list"
          role="listbox"
          aria-label={ariaLabel}
          style={menuStyle}
        >
          {options.map((option, index) => {
            const indentStyle = option.depth
              ? { paddingInlineStart: `${option.depth * 12}px` }
              : undefined
            if (option.header) {
              return (
                <li
                  key={`header:${option.value}`}
                  className="select-option is-header"
                  role="presentation"
                >
                  <span className="select-option-label" style={indentStyle}>
                    {option.label}
                  </span>
                </li>
              )
            }
            return (
              <li
                key={option.value}
                id={`${baseId}-option-${index}`}
                role="option"
                aria-selected={option.value === value}
                className={`select-option${option.value === value ? ' is-selected' : ''}${
                  index === activeIndex ? ' is-active' : ''
                }`}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={(event) => {
                  // 下拉可能嵌在 <label> 内，阻止 label 默认激活触发器导致关闭后又被重新打开。
                  event.preventDefault()
                  choose(option.value)
                }}
              >
                {option.preview && (
                  <span
                    className="select-option-preview"
                    style={{ background: option.preview }}
                    aria-hidden="true"
                  />
                )}
                <span className="select-option-label" style={indentStyle}>
                  {option.label}
                </span>
                {option.value === value && (
                  <Check size={14} className="select-option-check" aria-hidden="true" />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
