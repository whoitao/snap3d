import { getWebMessages } from '@snap3d/shared'
import type { Metadata } from 'next'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { DocsToc } from '@/components/docs-toc'
import { JsonLd } from '@/components/json-ld'
import { SiteFooter } from '@/components/site-footer'
import { buildBreadcrumbLd } from '@/lib/breadcrumb'
import { getDocsLocale, getDocsMessages, getDocsOutline } from '@/lib/docs'
import { renderManualMarkdown } from '@/lib/docs-render'
import { buildPageAlternates } from '@/lib/locale-routing'
import { buildPageMetadata } from '@/lib/page-metadata'
import { getWebPreferences } from '@/lib/server-preferences'
import { SITE_NAME, SITE_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'

const MANUAL_DIR = path.join(process.cwd(), 'docs')
const MANUAL_FILES = {
  'zh-CN': 'manual.zh-CN.md',
  'zh-TW': 'manual.zh-TW.md',
  'ja-JP': 'manual.ja.md',
  'ko-KR': 'manual.ko.md',
  'fr-FR': 'manual.fr.md',
  'de-DE': 'manual.de.md',
  'es-ES': 'manual.es.md',
  'pt-BR': 'manual.pt.md',
  'id-ID': 'manual.id.md',
  'ru-RU': 'manual.ru.md',
  'vi-VN': 'manual.vi.md',
  'hi-IN': 'manual.hi.md',
  'ar-SA': 'manual.ar.md',
  'en-US': 'manual.en.md',
} as const

export async function generateMetadata(): Promise<Metadata> {
  const { locale, localeExplicit } = await getWebPreferences()
  const docs = getDocsMessages(locale)

  return buildPageMetadata({
    title: docs.metaTitle,
    description: docs.metaDescription,
    locale,
    localeExplicit,
    path: '/docs',
    type: 'article',
  })
}

export default async function DocsPage() {
  const { locale, localeExplicit } = await getWebPreferences()
  const messages = getWebMessages(locale)
  const docs = getDocsMessages(locale)
  const canonical = buildPageAlternates(locale, localeExplicit, '/docs').canonical
  const articleJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: docs.metaTitle,
    description: docs.metaDescription,
    url: canonical,
    inLanguage: locale,
    author: { '@type': 'Organization', name: SITE_NAME },
    publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
  }
  const breadcrumbLd = buildBreadcrumbLd(locale, [
    { name: messages.navHome, path: '/' },
    { name: docs.heroTitle, path: '/docs' },
  ])
  const docsLocale = getDocsLocale(locale)
  const markdown = await readFile(
    path.join(MANUAL_DIR, MANUAL_FILES[docsLocale]),
    'utf8',
  )
  const html = renderManualMarkdown(markdown)

  return (
    <>
      <JsonLd data={[articleJsonLd, breadcrumbLd]} />
      <main
        className="container main-content docs-page"
        dir={docsLocale === 'ar-SA' ? 'rtl' : undefined}
      >
        <header className="docs-hero">
          <span className="docs-eyebrow">{docs.heroEyebrow}</span>
          <h1>{docs.heroTitle}</h1>
          <div className="docs-meta">
            {docs.heroMeta.map((item) => (
              <span className="docs-pill" key={item.label}>
                <strong>{item.label}</strong> {item.value}
              </span>
            ))}
          </div>
        </header>

        <div className="docs-layout">
          <DocsToc units={getDocsOutline(locale)} ariaLabel={docs.tocAriaLabel} />
          <article
            className="docs-content"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
