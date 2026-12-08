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
      <main className="container main-content">
        <section className="hero">
          <h1>{messages.homeTitle}</h1>
          <div className="actions">
            <Link className="button button-primary" href={primaryHref}>
              {primaryLabel}
            </Link>
            <Link className="button button-ghost" href="/editor/new?type=appliance">
              {messages.homeTryFree}
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
