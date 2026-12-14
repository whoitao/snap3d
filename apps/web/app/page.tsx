import { getWebMessages } from '@snap3d/shared'
import type { Metadata } from 'next'
import Link from 'next/link'

import { JsonLd } from '@/components/json-ld'
import { SiteFooter } from '@/components/site-footer'
import { buildPageAlternates } from '@/lib/locale-routing'
import { buildPageMetadata } from '@/lib/page-metadata'
import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'

export async function generateMetadata(): Promise<Metadata> {
  const { locale, localeExplicit } = await getWebPreferences()
  const messages = getWebMessages(locale)

  return buildPageMetadata({
    title: `${messages.appName} · ${messages.homeEyebrow}`,
    description: messages.homeSubtitle,
    locale,
    localeExplicit,
    path: '/',
  })
}

export default async function HomePage() {
  const [{ locale, localeExplicit }, session] = await Promise.all([
    getWebPreferences(),
    getWebSession(),
  ])
  const messages = getWebMessages(locale)
  const canonical = buildPageAlternates(locale, localeExplicit, '/').canonical
  const applicationJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: messages.appName,
    url: canonical,
    description: messages.homeSubtitle,
    inLanguage: locale,
    applicationCategory: 'DesignApplication',
    operatingSystem: 'Web',
    browserRequirements: 'Requires WebGL and a modern browser',
    isAccessibleForFree: true,
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    featureList: [
      'Browser-based 3D scene editor',
      'Parametric fasteners, gears, bearings, shafts, and walls with openings',
      'PBR materials and texture upload',
      'First-person walkthrough and share pages',
      'GLB export',
    ],
  }

  const primaryHref = session ? '/workspace' : '/register'
  const primaryLabel = session ? messages.homeCtaWorkspace : messages.homeCtaSignIn

  return (
    <>
      <JsonLd data={applicationJsonLd} />
      <main className="container main-content home-main">
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">{messages.homeEyebrow}</span>
            <h1>{messages.homeTitle}</h1>
            <p>{messages.homeSubtitle}</p>
            <div className="actions">
              <Link className="button button-primary hero-cta" href={primaryHref}>
                {primaryLabel}
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M3 8h9M8.5 4.5 12 8l-3.5 3.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </Link>
              <Link className="button button-ghost" href="/editor/new?type=appliance">
                {messages.homeTryFree}
              </Link>
            </div>
          </div>
          <div className="hero-visual" aria-hidden="true">
            <div className="hero-art">
              <img
                className="hero-art-img"
                src="/images/home/hero-part.webp"
                alt=""
                width={660}
                height={660}
                fetchPriority="high"
              />
              {/* 尺寸标注单独成层，颜色随 light/dark 主题切换 */}
              <span className="hero-art-annotations" />
            </div>
          </div>
        </section>
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
