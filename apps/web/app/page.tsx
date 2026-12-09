import { getWebMessages } from '@snap3d/shared'
import Link from 'next/link'

import { SiteFooter } from '@/components/site-footer'
import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'

export default async function HomePage() {
  const [{ locale }, session] = await Promise.all([getWebPreferences(), getWebSession()])
  const messages = getWebMessages(locale)

  const primaryHref = session ? '/workspace' : '/register'
  const primaryLabel = session ? messages.homeCtaWorkspace : messages.homeCtaSignIn

  return (
    <>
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
