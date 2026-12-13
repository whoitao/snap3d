import { getWebMessages, type PublicEnvironment, type PublicSharedShowcase } from '@snap3d/shared'
import type { Metadata } from 'next'
import Link from 'next/link'
import { cache } from 'react'

import { ShareViewer } from '@/components/share/share-viewer'
import { getWebPreferences } from '@/lib/server-preferences'
import { serverApiFetch } from '@/lib/server-api'
import { SITE_URL } from '@/lib/site'
import { storageUrl } from '@/lib/storage'

interface SharePageProps {
  params: Promise<{ token: string }>
}

/** generateMetadata 与页面共用一次发布快照请求。 */
const loadShowcase = cache((token: string) =>
  serverApiFetch<PublicSharedShowcase>(`/v1/showcase/share/${encodeURIComponent(token)}`),
)

export async function generateMetadata({ params }: SharePageProps): Promise<Metadata> {
  const [{ locale }, { token }] = await Promise.all([getWebPreferences(), params])
  const messages = getWebMessages(locale)
  const result = await loadShowcase(token)
  const canonical = `${SITE_URL}/share/${encodeURIComponent(token)}`

  if (!result.data) {
    return {
      title: result.status === 410 ? messages.shareRevokedTitle : messages.shareInvalidTitle,
      description: result.status === 410 ? messages.shareRevokedDesc : messages.shareInvalidDesc,
      alternates: { canonical },
      robots: { index: false, follow: false },
    }
  }

  const showcase = result.data
  const title = `${showcase.name} · ${showcase.projectType.name} · Snap3D`
  const description =
    showcase.description?.trim() ||
    (locale.startsWith('zh')
      ? `在 Snap3D 上查看「${showcase.name}」3D 场景（${showcase.projectType.name}）。`
      : `View "${showcase.name}", a ${showcase.projectType.name} 3D scene made with Snap3D.`)
  const image = storageUrl(showcase.thumbnailUrl)

  return {
    title,
    description,
    alternates: { canonical },
    // unlisted/private 分享链接只供持有者访问，不进入搜索与 AI 索引。
    robots: showcase.visibility === 'public' ? undefined : { index: false, follow: true },
    openGraph: {
      type: 'website',
      url: canonical,
      siteName: 'Snap3D',
      title,
      description,
      images: image ? [{ url: image, alt: showcase.name }] : undefined,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: image ? [image] : undefined,
    },
  }
}

/** M7 只读展示页：读取发布快照，支持轨道 / 漫游 / 巡游三种模式。 */
export default async function SharePage({ params }: SharePageProps) {
  const [{ locale }, { token }] = await Promise.all([getWebPreferences(), params])
  const messages = getWebMessages(locale)

  const result = await loadShowcase(token)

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
