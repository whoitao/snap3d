import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

const RELEASES_BASE = 'https://github.com/whoitao/snap3d/releases/latest/download'

/** releases.json 是站内别名，Release 里的实际资产叫 desktop.json。 */
const ASSETS: Record<string, string> = {
  'latest.json': 'latest.json',
  'releases.json': 'desktop.json',
}

/**
 * 桌面端发布清单的同源代理。
 * GitHub 资产地址会先 302 到 release-assets 存储；如果在 Vercel rewrite 里直连，
 * 浏览器会跟着跳到 github.com 并被 CORS 拦截，所以这里由服务端跟随重定向后返回 JSON。
 */
export async function GET(_request: Request, { params }: { params: Promise<{ asset: string }> }) {
  const asset = ASSETS[(await params).asset]
  if (!asset) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 })
  }

  try {
    const response = await fetch(`${RELEASES_BASE}/${asset}`, {
      cache: 'no-store',
      redirect: 'follow',
    })
    if (!response.ok) {
      return NextResponse.json({ error: 'upstream_error' }, { status: 502 })
    }

    return new Response(await response.text(), {
      status: 200,
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300',
      },
    })
  } catch {
    return NextResponse.json({ error: 'upstream_unreachable' }, { status: 502 })
  }
}
