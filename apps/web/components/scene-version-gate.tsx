'use client'

import { type SceneVersionGate as SceneVersionGateInfo } from '@snap3d/scene'
import { formatWebMessage } from '@snap3d/shared'
import Link from 'next/link'

import { useWebPreferences } from '@/components/preferences-provider'

interface SceneVersionGateProps {
  gate: SceneVersionGateInfo
  /** 返回入口：首页（分享页/游客）或工作台（登录编辑器）。 */
  backTo?: 'home' | 'workspace'
}

/**
 * Q1 硬门槛：旧客户端读到 v3 场景时阻断渲染，提示刷新到最新版本。
 * 必须在 normalizeScene 之前判定，否则数据会被静默降级成残缺场景。
 */
export function SceneVersionGate({ gate, backTo = 'home' }: SceneVersionGateProps) {
  const { messages } = useWebPreferences()
  const backHref = backTo === 'workspace' ? '/workspace' : '/'
  const backLabel = backTo === 'workspace' ? messages.editorBackWorkspace : messages.shareBackHome

  return (
    <main className="container auth-main">
      <section className="auth-card">
        <span className="eyebrow">{messages.sceneVersionGateEyebrow}</span>
        <h1>{messages.sceneVersionGateTitle}</h1>
        <p className="muted">
          {formatWebMessage(messages.sceneVersionGateDesc, {
            current: gate.currentVersion,
            supported: gate.supportedVersion,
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
