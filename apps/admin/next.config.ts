import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  transpilePackages: ['@snap3d/shared', '@snap3d/ui'],
  // 无前缀的 env 需要显式注入到客户端 bundle（admin/lib/api.ts 在浏览器里读取）
  env: {
    S3D_CLIENT_API_BASE_URL: process.env.S3D_CLIENT_API_BASE_URL ?? '',
  },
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
