import { getWebMessages } from '@snap3d/shared'
import { GitBranch, Mail, MessageCircle } from 'lucide-react'
import type { Metadata } from 'next'

import { SiteFooter } from '@/components/site-footer'
import { JsonLd } from '@/components/json-ld'
import { buildBreadcrumbLd } from '@/lib/breadcrumb'
import { buildPageMetadata } from '@/lib/page-metadata'
import { getWebPreferences } from '@/lib/server-preferences'

export async function generateMetadata(): Promise<Metadata> {
  const { locale, localeExplicit } = await getWebPreferences()
  const messages = getWebMessages(locale)

  return buildPageMetadata({
    title: `${messages.appName} · ${messages.helpTitle}`,
    description: messages.helpIntro,
    locale,
    localeExplicit,
    path: '/help',
  })
}

export default async function HelpPage() {
  const { locale } = await getWebPreferences()
  const messages = getWebMessages(locale)
  const breadcrumbLd = buildBreadcrumbLd(locale, [
    { name: messages.navHome, path: '/' },
    { name: messages.helpTitle, path: '/help' },
  ])

  return (
    <>
      <JsonLd data={breadcrumbLd} />
      <main className="container main-content">
        <section className="help-page">
          <h1>{messages.helpTitle}</h1>
          <p>{messages.helpIntro}</p>
          <ul className="help-contacts">
            <li className="help-contact">
              <span className="help-contact-icon" aria-hidden="true">
                <GitBranch size={16} />
              </span>
              <span className="help-contact-label">GitHub</span>
              <a href="https://github.com/whoitao/snap3d" target="_blank" rel="noreferrer">
                github.com/whoitao/snap3d
              </a>
            </li>
            <li className="help-contact">
              <span className="help-contact-icon" aria-hidden="true">
                <Mail size={16} />
              </span>
              <span className="help-contact-label">{messages.emailLabel}</span>
              <a href="mailto:whoitao@163.com">whoitao@163.com</a>
            </li>
            <li className="help-contact">
              <span className="help-contact-icon" aria-hidden="true">
                <MessageCircle size={16} />
              </span>
              <span className="help-contact-label">{messages.wechatLabel}</span>
              <span className="help-contact-value">whoitao</span>
            </li>
          </ul>
        </section>
      </main>
      <SiteFooter messages={messages} />
    </>
  )
}
