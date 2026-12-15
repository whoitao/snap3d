'use client'

import type { SceneCapability } from '@snap3d/scene'
import { formatWebMessage } from '@snap3d/shared'
import Link from 'next/link'

import { useWebPreferences } from '@/components/preferences-provider'

interface SceneCapabilityGateProps {
  capabilities: readonly SceneCapability[]
  backTo?: 'home' | 'workspace'
}

/**
 * M0-3：分享页的能力硬门槛。
 *
 * 保存侧已经用 409 阻止旧客户端覆盖新场景；这里负责兜住“旧缓存 bundle”
 * 读到新字段的情况，避免 strictObject 静默 strip 后渲染出错误场景。
 */
export function SceneCapabilityGate({ capabilities, backTo = 'home' }: SceneCapabilityGateProps) {
  const { messages } = useWebPreferences()
  const backHref = backTo === 'workspace' ? '/workspace' : '/'
  const backLabel = backTo === 'workspace' ? messages.editorBackWorkspace : messages.shareBackHome

  return (
    <main className="container auth-main">
      <section className="auth-card">
        <span className="eyebrow">{messages.sceneVersionGateEyebrow}</span>
        <h1>{messages.sceneCapabilityGateTitle}</h1>
        <p className="muted">
          {formatWebMessage(messages.sceneCapabilityGateDesc, {
            capabilities: capabilities.join(', '),
          })}
        </p>
        <div className="actions">
          <button
            type="button"
            className="button button-primary"
            onClick={() => window.location.reload()}
          >
            {messages.sceneVersionGateReload}
          </button>
          <Link className="button button-ghost" href={backHref}>
            {backLabel}
          </Link>
        </div>
      </section>
    </main>
  )
}
