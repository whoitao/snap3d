import { formatWebMessage, type WebMessages } from '@snap3d/shared'
import Link from 'next/link'

/** 站点版权栏：首页与登录/注册页共用。 */
export function SiteFooter({ messages }: { messages: WebMessages }) {
  return (
    <footer className="site-footer">
      <div className="container site-footer-inner">
        <span>
          {formatWebMessage(messages.footerCopyright, { year: new Date().getFullYear() })}
        </span>
        <div className="site-footer-links">
          <Link href="/download">{messages.navDownload}</Link>
          <Link href="/help">{messages.help}</Link>
        </div>
      </div>
    </footer>
  )
}
