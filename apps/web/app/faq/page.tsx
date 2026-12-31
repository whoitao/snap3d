import { getWebMessages } from '@snap3d/shared'
import type { Metadata } from 'next'

import { JsonLd } from '@/components/json-ld'
import { SiteFooter } from '@/components/site-footer'
import { buildBreadcrumbLd } from '@/lib/breadcrumb'
import { buildFaqLd, getFaqContent } from '@/lib/faq-content'
import { buildPageAlternates } from '@/lib/locale-routing'
import { buildPageMetadata } from '@/lib/page-metadata'
import { getWebPreferences } from '@/lib/server-preferences'

export async function generateMetadata(): Promise<Metadata> {
  const { locale, localeExplicit } = await getWebPreferences()
  const messages = getWebMessages(locale)
  const faq = getFaqContent(locale)

  return buildPageMetadata({
    title: `${messages.appName} · ${messages.faq}`,
    description: faq.pageIntro,
    locale,
    localeExplicit,
    path: '/faq',
  })
}

/** FAQ 中心：可见问答与 FAQPage JSON-LD 同源，是生成式引擎引用率最高的页面形态。 */
export default async function FaqPage() {
  const { locale, localeExplicit } = await getWebPreferences()
  const messages = getWebMessages(locale)
  const faq = getFaqContent(locale)
  const canonical = buildPageAlternates(locale, localeExplicit, '/faq').canonical
  const faqLd = buildFaqLd(canonical, locale, faq.items)
  const breadcrumbLd = buildBreadcrumbLd(locale, [
    { name: messages.navHome, path: '/' },
    { name: messages.faq, path: '/faq' },
  ])

  return (
    <>
      <JsonLd data={[faqLd, breadcrumbLd]} />
      <main className="container main-content faq-page">
        <section className="faq-section">
          <h1>{messages.faq}</h1>
          <p className="muted">{faq.pageIntro}</p>
          <div className="faq-list">
            {faq.items.map((item) => {
              const parts = item.link ? item.answer.split(item.link.text) : [item.answer]
              return (
                <section className="faq-item" key={item.question}>
                  <h2>{item.question}</h2>
                  <p>
                    {parts.map((part, index) => (
                      <span key={index}>
                        {index > 0 && (
                          <a href={item.link!.url} target="_blank" rel="noreferrer">
                            {item.link!.text}
                          </a>
                        )}
                        {part}
                      </span>
                    ))}
                  </p>
                </section>
              )
            })}
          </div>
        </section>
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
