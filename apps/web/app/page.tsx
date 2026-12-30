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
    // 与 homeFacts.capabilities / llms.txt 口径一致，供 AI 引擎交叉验证。
    featureList: [
      'Browser editor with scene hierarchy, snapping, and undo/redo',
      'Parametric parts: fasteners, gears, bearings, shafts, and walls with openings',
      'PBR materials, texture upload, and lighting presets',
      'Motion and path animation for assembled models',
      'First-person walkthroughs and read-only share pages (orbit / walk / tour)',
      'Export to GLB / glTF / STL for other engines and web viewers',
    ],
    mainEntityOfPage: canonical,
  }

  const primaryHref = session ? '/workspace' : '/register'
  const primaryLabel = session ? messages.homeCtaWorkspace : messages.homeCtaSignIn

  // homeFacts 文案在 messages 中是扁平键，这里组装成区块所需的数组。
  const homeCapabilities = [
    messages.homeCapability1,
    messages.homeCapability2,
    messages.homeCapability3,
    messages.homeCapability4,
    messages.homeCapability5,
    messages.homeCapability6,
  ]
  const homeUseCases = [
    { title: messages.homeUseCase1Title, description: messages.homeUseCase1Description },
    { title: messages.homeUseCase2Title, description: messages.homeUseCase2Description },
    { title: messages.homeUseCase3Title, description: messages.homeUseCase3Description },
    { title: messages.homeUseCase4Title, description: messages.homeUseCase4Description },
  ]
  const homeAudienceFit = [
    messages.homeAudienceFit1,
    messages.homeAudienceFit2,
    messages.homeAudienceFit3,
  ]
  const homeAudienceNotFit = [
    messages.homeAudienceNotFit1,
    messages.homeAudienceNotFit2,
    messages.homeAudienceNotFit3,
  ]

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
        {/* GEO 事实区块：定义、能力、场景与边界，文案口径与 llms.txt / FAQ 一致。 */}
        <section className="home-facts">
          <p className="home-definition">{messages.homeFactsDefinition}</p>
          <div className="home-block">
            <h2>{messages.homeCapabilitiesTitle}</h2>
            <ul className="home-capability-list">
              {homeCapabilities.map((capability) => (
                <li key={capability}>{capability}</li>
              ))}
            </ul>
          </div>
          <div className="home-block">
            <h2>{messages.homeUseCasesTitle}</h2>
            <div className="home-case-grid">
              {homeUseCases.map((useCase) => (
                <article className="home-case-card" key={useCase.title}>
                  <h3>{useCase.title}</h3>
                  <p>{useCase.description}</p>
                </article>
              ))}
            </div>
          </div>
          <div className="home-block">
            <h2>{messages.homeAudienceTitle}</h2>
            <div className="home-audience-grid">
              <div className="home-audience-col">
                <span className="home-audience-label home-audience-fit">
                  {messages.homeAudienceFitLabel}
                </span>
                <ul>
                  {homeAudienceFit.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              <div className="home-audience-col">
                <span className="home-audience-label home-audience-notfit">
                  {messages.homeAudienceNotFitLabel}
                </span>
                <ul>
                  {homeAudienceNotFit.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
