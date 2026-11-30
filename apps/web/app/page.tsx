import { getWebMessages } from '@snap3d/shared'
import Link from 'next/link'

import { getWebPreferences } from '@/lib/server-preferences'
import { getWebSession } from '@/lib/session'

export default async function HomePage() {
  const [{ locale }, session] = await Promise.all([getWebPreferences(), getWebSession()])
  const messages = getWebMessages(locale)

  const features = [
    {
      title: messages.homeFeatureEditorTitle,
      description: messages.homeFeatureEditorDesc,
    },
    {
      title: messages.homeFeatureLibraryTitle,
      description: messages.homeFeatureLibraryDesc,
    },
    {
      title: messages.homeFeatureAccountTitle,
      description: messages.homeFeatureAccountDesc,
    },
  ]

  const primaryHref = session ? '/workspace' : '/register'
  const primaryLabel = session ? messages.homeCtaWorkspace : messages.homeCtaSignIn

  return (
    <main className="container main-content">
      <section className="hero">
        <h1>{messages.homeTitle}</h1>
        <p>{messages.homeSubtitle}</p>
        <div className="actions">
          <Link className="button button-primary" href={primaryHref}>
            {primaryLabel}
          </Link>
          <Link className="button button-ghost" href="/editor/new?type=appliance">
            {messages.homeTryFree}
          </Link>
          <Link className="button button-ghost" href={session ? '/settings' : '/login'}>
            {session ? messages.navSettings : messages.signIn}
          </Link>
        </div>
        <span className="status">{messages.homeTryFreeHint}</span>
      </section>

      <section className="section">
        <div className="grid">
          {features.map((item) => (
            <article className="card" key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.description}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}
