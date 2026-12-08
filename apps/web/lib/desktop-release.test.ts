import { describe, expect, it } from 'vitest'

import {
  detectDesktopPlatform,
  formatBytes,
  parseDesktopRelease,
  shortSha,
} from './desktop-release'

const SHA = 'a'.repeat(64)

function manifest(overrides: Record<string, unknown> = {}) {
  return {
    version: '0.1.0',
    pubDate: '2026-12-08T00:00:00.000Z',
    notes: '首个桌面版本',
    downloads: [
      {
        platform: 'macos',
        arch: 'universal',
        label: 'macOS Universal',
        url: 'https://github.com/whoitao/snap3d/releases/download/desktop-v0.1.0/Snap3D.dmg',
        size: 5242880,
        sha256: SHA.toUpperCase(),
      },
      {
        platform: 'windows',
        arch: 'x64',
        label: 'Windows x64',
        url: 'https://github.com/whoitao/snap3d/releases/download/desktop-v0.1.0/Snap3D-setup.exe',
        size: 7340032,
        sha256: SHA,
      },
    ],
    ...overrides,
  }
}

describe('parseDesktopRelease', () => {
  it('parses a valid manifest and normalizes hashes', () => {
    const release = parseDesktopRelease(manifest())
    expect(release?.version).toBe('0.1.0')
    expect(release?.downloads).toHaveLength(2)
    expect(release?.downloads[0]?.sha256).toBe(SHA)
    expect(release?.releasesUrl).toContain('github.com/whoitao/snap3d/releases')
  })

  it('drops invalid downloads and rejects empty releases', () => {
    const release = parseDesktopRelease(
      manifest({
        downloads: [
          { platform: 'linux', arch: 'x64', url: 'https://example.com/a', sha256: SHA },
          { platform: 'macos', arch: 'universal', url: 'http://insecure', sha256: SHA },
          { platform: 'windows', arch: 'x64', url: 'https://example.com/b', sha256: 'nope' },
        ],
      }),
    )
    expect(release).toBeNull()
  })

  it('rejects missing versions', () => {
    expect(parseDesktopRelease(manifest({ version: '' }))).toBeNull()
    expect(parseDesktopRelease(null)).toBeNull()
  })
})

describe('formatBytes', () => {
  it('formats common sizes', () => {
    expect(formatBytes(0)).toBe('0 B')
    expect(formatBytes(1024)).toBe('1.00 KB')
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.00 MB')
    expect(formatBytes(150 * 1024 * 1024)).toBe('150 MB')
  })
})

describe('detectDesktopPlatform', () => {
  it('matches desktop user agents only', () => {
    expect(
      detectDesktopPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'),
    ).toBe('macos')
    expect(detectDesktopPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows')
    expect(
      detectDesktopPlatform(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
      ),
    ).toBeNull()
  })
})

describe('shortSha', () => {
  it('truncates long hashes', () => {
    expect(shortSha(SHA)).toBe(`${'a'.repeat(24)}…`)
    expect(shortSha('abc')).toBe('abc')
  })
})
