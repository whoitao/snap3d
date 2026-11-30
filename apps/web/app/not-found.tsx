import { getWebMessages } from '@snap3d/shared'
import Link from 'next/link'

import { getWebPreferences } from '@/lib/server-preferences'

export default async function NotFound() {
  const { locale } = await getWebPreferences()
  const messages = getWebMessages(locale)

  return (
    <main className="container auth-main">
      <section className="auth-card">
        <h1>{messages.notFoundTitle}</h1>
        <p className="muted">{messages.notFoundDesc}</p>
        <Link className="button button-primary" href="/">
          {messages.backHome}
        </Link>
      </section>
    </main>
  )
}
