import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  transpilePackages: ['@snap3d/shared', '@snap3d/ui'],
  async rewrites() {
    return [{ source: '/favicon.ico', destination: '/favicon.svg' }]
  },
  // “跟随系统”主题需要首帧就知道系统配色；Chromium 通过客户端提示提供。
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Accept-CH', value: 'Sec-CH-Prefers-Color-Scheme' },
          { key: 'Critical-CH', value: 'Sec-CH-Prefers-Color-Scheme' },
          { key: 'Vary', value: 'Sec-CH-Prefers-Color-Scheme' },
        ],
      },
    ]
  },
}

export default nextConfig
