import { getWebMessages, type PublicEnvironment, type PublicSharedShowcase } from '@snap3d/shared'
import Link from 'next/link'

import { ShareViewer } from '@/components/share/share-viewer'
import { getWebPreferences } from '@/lib/server-preferences'
import { serverApiFetch } from '@/lib/server-api'

interface SharePageProps {
  params: Promise<{ token: string }>
}

/** M7 只读展示页：读取发布快照，支持轨道 / 漫游 / 巡游三种模式。 */
export default async function SharePage({ params }: SharePageProps) {
  const [{ locale }, { token }] = await Promise.all([getWebPreferences(), params])
  const messages = getWebMessages(locale)

  const result = await serverApiFetch<PublicSharedShowcase>(
    `/v1/showcase/share/${encodeURIComponent(token)}`,
  )

  if (result.status === 410) {
    return (
      <main className="container auth-main">
        <section className="auth-card">
          <span className="eyebrow">410</span>
          <h1>{messages.shareRevokedTitle}</h1>
          <p className="muted">{messages.shareRevokedDesc}</p>
          <Link className="button button-primary" href="/">
            {messages.shareBackHome}
          </Link>
        </section>
      </main>
    )
  }

  if (!result.data) {
    return (
      <main className="container auth-main">
        <section className="auth-card">
          <span className="eyebrow">404</span>
          <h1>{messages.shareInvalidTitle}</h1>
          <p className="muted">{messages.shareInvalidDesc}</p>
          <Link className="button button-primary" href="/">
            {messages.shareBackHome}
          </Link>
        </section>
      </main>
    )
  }

  // 渲染环境与编辑器/导出共用公开环境预设目录；取不到时由解析器回退默认渲染。
  const environmentsResult = await serverApiFetch<{ items: PublicEnvironment[] }>(
    `/v1/library/environments?projectTypeId=${encodeURIComponent(result.data.projectType.id)}`,
  )
  const environments = environmentsResult.data?.items ?? []

  return <ShareViewer showcase={result.data} environments={environments} />
}
