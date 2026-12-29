import { LoadingLogo } from '@/components/loading-logo'
import { maintenanceMessageFor, type SiteSettings } from '@/lib/site-settings'

interface MaintenanceNoticeProps {
  settings: SiteSettings
  locale: string
  label: string
  siteName: string
  defaultMessage: string
}

/** 站点维护页：正式环境开启维护后，替代所有 Web 页面渲染。 */
export function MaintenanceNotice({
  settings,
  locale,
  label,
  siteName,
  defaultMessage,
}: MaintenanceNoticeProps) {
  const message = maintenanceMessageFor(settings, locale, defaultMessage)

  return (
    <main className="maintenance-page">
      <section className="maintenance-card" role="status" aria-live="polite">
        <LoadingLogo size={64} spinDuration="8s" />
        <p className="maintenance-eyebrow">{label}</p>
        <h1 className="maintenance-title">{siteName}</h1>
        <p className="maintenance-message">{message}</p>
      </section>
    </main>
  )
}
