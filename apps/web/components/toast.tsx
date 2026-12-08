'use client'

import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'

export type ToastTone = 'success' | 'error' | 'info'

interface ToastProps {
  message: string
  tone?: ToastTone
  onClose: () => void
  closeLabel?: string
  /** 毫秒；默认 4200，错误提示稍长。 */
  duration?: number
  /** 可选行内动作，如“在文件夹中显示”。 */
  action?: { label: string; onClick: () => void }
}

/** 浮层吐司：提示不参与页面布局，不挤压内容。 */
export function Toast({
  message,
  tone = 'success',
  onClose,
  closeLabel,
  duration,
  action,
}: ToastProps) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  const timeout = duration ?? (tone === 'error' ? 6000 : 4200)

  useEffect(() => {
    const id = window.setTimeout(() => closeRef.current(), timeout)
    return () => window.clearTimeout(id)
  }, [message, timeout])

  return (
    <div className={`web-toast is-${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <span>{message}</span>
      {action && (
        <button type="button" className="toast-action" onClick={action.onClick}>
          {action.label}
        </button>
      )}
      <button
        type="button"
        className="icon-button"
        aria-label={closeLabel ?? 'close'}
        onClick={() => closeRef.current()}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
