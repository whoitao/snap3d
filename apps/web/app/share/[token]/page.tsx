import { getWebMessages, type PublicEnvironment, type PublicSharedShowcase } from '@snap3d/shared'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'

import { JsonLd } from '@/components/json-ld'
import { ShareViewer } from '@/components/share/share-viewer'
import { buildBreadcrumbLd } from '@/lib/breadcrumb'
import { buildPageAlternates } from '@/lib/locale-routing'
import { buildPageMetadata } from '@/lib/page-metadata'
import { getWebPreferences } from '@/lib/server-preferences'
import { serverApiFetch } from '@/lib/server-api'
import { SITE_NAME, SITE_URL } from '@/lib/site'
import { storageUrl } from '@/lib/storage'

interface SharePageProps {
  params: Promise<{ token: string }>
}

/** generateMetadata 与页面共用一次发布快照请求。 */
const loadShowcase = cache((token: string, locale: string) =>
  serverApiFetch<PublicSharedShowcase>(
    `/v1/showcase/share/${encodeURIComponent(token)}?locale=${encodeURIComponent(locale)}`,
  ),
)

/** 失效分享的统一提示；由代理或页面在 410/404 时渲染。 */
function ShareErrorCard(props: {
  code: string
  title: string
  description: string
  backLabel: string
}) {
  return (
    <main className="container auth-main">
      <section className="auth-card">
        <span className="eyebrow">{props.code}</span>
        <h1>{props.title}</h1>
        <p className="muted">{props.description}</p>
        <Link className="button button-primary" href="/">
          {props.backLabel}
        </Link>
      </section>
    </main>
  )
}

export async function generateMetadata({ params }: SharePageProps): Promise<Metadata> {
  const [{ locale, localeExplicit }, { token }] = await Promise.all([getWebPreferences(), params])
  const messages = getWebMessages(locale)
  const path = `/share/${encodeURIComponent(token)}`
  const revokedMetadata = buildPageMetadata({
    title: messages.shareRevokedTitle,
    description: messages.shareRevokedDesc,
    locale,
    localeExplicit,
    path,
    robots: { index: false, follow: false },
  })

  const result = await loadShowcase(token, locale)
  if (!result.data) {
    if (result.status === 410) return revokedMetadata

    return buildPageMetadata({
      title: messages.shareInvalidTitle,
      description: messages.shareInvalidDesc,
      locale,
      localeExplicit,
      path,
      robots: { index: false, follow: false },
    })
  }

  const showcase = result.data
  const title = `${showcase.name} · ${showcase.projectType.name} · Snap3D`
  const description =
    showcase.description?.trim() ||
    (locale.startsWith('zh')
      ? `在 Snap3D 上查看「${showcase.name}」3D 场景（${showcase.projectType.name}）。`
      : `View "${showcase.name}", a ${showcase.projectType.name} 3D scene made with Snap3D.`)
  const image = storageUrl(showcase.thumbnailUrl)

  return buildPageMetadata({
    title,
    description,
    locale,
    localeExplicit,
    path,
    images: image ? [{ url: image, alt: showcase.name }] : undefined,
    // unlisted/private 分享链接只供持有者访问，不进入搜索与 AI 索引。
    robots: showcase.visibility === 'public' ? undefined : { index: false, follow: true },
  })
}

/** M7 只读展示页：读取发布快照，支持轨道 / 漫游 / 巡游三种模式。 */
export default async function SharePage({ params }: SharePageProps) {
  const [{ locale, localeExplicit }, { token }] = await Promise.all([getWebPreferences(), params])
  const messages = getWebMessages(locale)

  const result = await loadShowcase(token, locale)

  if (result.status === 410) {
    return (
      <ShareErrorCard
        code="410"
        title={messages.shareRevokedTitle}
        description={messages.shareRevokedDesc}
        backLabel={messages.shareBackHome}
      />
    )
  }

  // 缺失、下架或已删除的分享返回真实 404。
  if (!result.data) notFound()

  // 渲染环境与编辑器/导出共用公开环境预设目录；取不到时由解析器回退默认渲染。
  const environmentsResult = await serverApiFetch<{ items: PublicEnvironment[] }>(
    `/v1/library/environments?projectTypeId=${encodeURIComponent(result.data.projectType.id)}&locale=${encodeURIComponent(locale)}`,
  )
  const environments = environmentsResult.data?.items ?? []

  const canonical = buildPageAlternates(
    locale,
    localeExplicit,
    `/share/${encodeURIComponent(token)}`,
  ).canonical
  const image = storageUrl(result.data.thumbnailUrl)
  const modelJsonLd = {
    '@context': 'https://schema.org',
    '@type': '3DModel',
    name: result.data.name,
    description: result.data.description ?? undefined,
    url: canonical,
    image: image ? [image] : undefined,
    thumbnailUrl: image ?? undefined,
    inLanguage: locale,
    encodingFormat: 'model/gltf-binary',
    isAccessibleForFree: true,
    creator: {
      '@type': 'Person',
      name: result.data.owner.displayName,
      alternateName: result.data.owner.username,
    },
    datePublished: result.data.publishedAt ?? undefined,
    dateModified: result.data.updatedAt,
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: SITE_URL },
  }
  const breadcrumbLd = buildBreadcrumbLd(locale, [
    { name: messages.appName, path: '/' },
    { name: result.data.name, path: `/share/${encodeURIComponent(token)}` },
  ])

  return (
    <>
      <JsonLd data={[modelJsonLd, breadcrumbLd]} />
      <ShareViewer showcase={result.data} environments={environments} />
    </>
  )
}
