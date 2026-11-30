import type { NextConfig } from 'next'

const API_BASE_URL = process.env.S3D_API_BASE_URL ?? 'http://localhost:3001'

const nextConfig: NextConfig = {
  transpilePackages: ['@snap3d/shared', '@snap3d/scene', '@snap3d/ui'],
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${API_BASE_URL}/api/:path*` },
      { source: '/favicon.ico', destination: '/favicon.svg' },
    ]
  },
}

export default nextConfig
