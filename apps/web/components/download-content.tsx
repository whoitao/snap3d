'use client'

import { formatWebMessage, type WebMessages } from '@snap3d/shared'
import { track } from '@vercel/analytics'
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Laptop,
  Monitor,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { useWebPreferences } from '@/components/preferences-provider'
import { copyText } from '@/lib/desktop-bridge'
import {
  detectDesktopPlatform,
  formatBytes,
  formatReleaseDate,
  parseDesktopRelease,
  shortSha,
  type DesktopDownload,
  type DesktopPlatform,
  type DesktopRelease,
} from '@/lib/desktop-release'

type LoadStatus = 'loading' | 'ready' | 'empty' | 'error'

export function DownloadContent({ messages }: { messages: WebMessages }) {
  const { locale } = useWebPreferences()
  const [status, setStatus] = useState<LoadStatus>('loading')
  const [release, setRelease] = useState<DesktopRelease | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [platform, setPlatform] = useState<DesktopPlatform | null>(null)
  const [copied, setCopied] = useState('')

  useEffect(() => {
    setPlatform(detectDesktopPlatform(navigator.userAgent))
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    setRelease(null)

    fetch('/desktop/releases.json', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (response.status === 404) {
          setStatus('empty')
          return
        }
        if (!response.ok) {
          setStatus('error')
          return
        }
        const parsed = parseDesktopRelease(await response.json().catch(() => null))
        if (parsed) {
          setRelease(parsed)
          setStatus('ready')
        } else {
          setStatus('error')
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error')
      })

    return () => controller.abort()
  }, [attempt])

  const platformName = platform === 'macos' ? 'macOS' : platform === 'windows' ? 'Windows' : ''
  const downloads = release
    ? [...release.downloads].sort(
        (left, right) => Number(right.platform === platform) - Number(left.platform === platform),
      )
    : []

  const handleCopy = async (sha256: string) => {
    if (!(await copyText(sha256))) return
    setCopied(sha256)
    window.setTimeout(() => setCopied((current) => (current === sha256 ? '' : current)), 2000)
  }

  return (
    <div className="download-page">
      <header className="download-head">
        <span className="eyebrow">macOS · Windows</span>
        <h1>{messages.downloadTitle}</h1>
        <p>{messages.downloadSubtitle}</p>
      </header>

      {status === 'loading' && (
        <div className="download-state">
          <p>{messages.downloadLoading}</p>
        </div>
      )}

      {status === 'empty' && (
        <div className="download-state">
          <h2>{messages.downloadNoReleaseTitle}</h2>
          <p>{messages.downloadNoReleaseDesc}</p>
        </div>
      )}

      {status === 'error' && (
        <div className="download-state">
          <p>{messages.downloadLoadError}</p>
          <button
            type="button"
            className="button button-ghost button-sm"
            onClick={() => setAttempt((value) => value + 1)}
          >
            {messages.downloadRetry}
          </button>
        </div>
      )}

      {status === 'ready' && release && (
        <>
          <article className="download-card">
            <div className="download-card-head">
              <div className="download-card-title">
                <h2>Snap3D</h2>
                <span className="download-version">
                  {formatWebMessage(messages.downloadVersion, { version: release.version })}
                </span>
              </div>
              <a
                className="download-all"
                href={release.releasesUrl}
                target="_blank"
                rel="noreferrer"
              >
                {messages.downloadAllReleases}
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>

            <div className="download-meta">
              {release.pubDate && (
                <span>
                  {formatWebMessage(messages.downloadPublished, {
                    date: formatReleaseDate(release.pubDate, locale),
                  })}
                </span>
              )}
              {platformName && (
                <span className="download-detected">
                  {formatWebMessage(messages.downloadDetected, { platform: platformName })}
                </span>
              )}
            </div>

            <ul className="download-list">
              {downloads.map((item) => (
                <DownloadRow
                  key={`${item.platform}-${item.arch}`}
                  item={item}
                  current={item.platform === platform}
                  copied={copied === item.sha256}
                  version={release.version}
                  messages={messages}
                  onCopy={handleCopy}
                />
              ))}
            </ul>

            {release.notes && (
              <div className="download-notes">
                <h3>{messages.downloadNotes}</h3>
                <p>{release.notes}</p>
              </div>
            )}
          </article>

          <div className="download-guides">
            <article className="download-guide">
              <h3>
                <ShieldCheck size={16} aria-hidden="true" />
                {messages.downloadFirstRun}
              </h3>
              <p>
                <strong>{messages.downloadPlatformMac}</strong>
                {messages.downloadMacFirstRun}
              </p>
              <p>
                <strong>{messages.downloadPlatformWindows}</strong>
                {messages.downloadWindowsFirstRun}
              </p>
            </article>
            <article className="download-guide">
              <h3>
                <RefreshCw size={16} aria-hidden="true" />
                {messages.downloadAutoUpdateTitle}
              </h3>
              <p>{messages.downloadAutoUpdate}</p>
            </article>
          </div>
        </>
      )}
    </div>
  )
}

interface DownloadRowProps {
  item: DesktopDownload
  current: boolean
  copied: boolean
  version: string
  messages: WebMessages
  onCopy: (sha256: string) => void
}

function DownloadRow({ item, current, copied, version, messages, onCopy }: DownloadRowProps) {
  const Icon = item.platform === 'macos' ? Laptop : Monitor
  const platformLabel =
    item.platform === 'macos' ? messages.downloadPlatformMac : messages.downloadPlatformWindows
  const archLabel =
    item.arch === 'universal'
      ? messages.downloadArchUniversal
      : item.arch === 'x64' || item.arch === 'x86_64'
        ? messages.downloadArchX64
        : item.arch

  return (
    <li className={current ? 'download-item is-current' : 'download-item'}>
      <span className="download-item-icon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <div className="download-item-body">
        <div className="download-item-name">
          <strong>{platformLabel}</strong>
          {current && <span className="download-badge">{messages.downloadRecommended}</span>}
        </div>
        <span className="download-item-meta">
          {archLabel} · {formatWebMessage(messages.downloadSize, { size: formatBytes(item.size) })}
        </span>
        <button
          type="button"
          className={copied ? 'download-sha is-copied' : 'download-sha'}
          title={item.sha256}
          aria-label={copied ? messages.downloadCopied : messages.downloadCopySha}
          onClick={() => onCopy(item.sha256)}
        >
          {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
          <span>
            {copied ? messages.downloadCopied : `${messages.downloadSha} ${shortSha(item.sha256)}`}
          </span>
        </button>
      </div>
      <a
        className="button button-primary button-sm download-button"
        href={item.url}
        onClick={() =>
          track('desktop_download', {
            platform: item.platform,
            arch: item.arch,
            version,
          })
        }
      >
        <Download size={15} aria-hidden="true" />
        {messages.downloadDownload}
      </a>
    </li>
  )
}
