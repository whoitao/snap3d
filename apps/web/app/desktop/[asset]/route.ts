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
/** GitHub 在本机网络下可能长时间无响应，超时后尽早返回，避免页面一直 loading。 */
const UPSTREAM_TIMEOUT_MS = 5_000

export async function GET(_request: Request, { params }: { params: Promise<{ asset: string }> }) {
  const asset = ASSETS[(await params).asset]
  if (!asset) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 })
  }

  try {
    const response = await fetch(`${RELEASES_BASE}/${asset}`, {
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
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
  } catch (error) {
    const timedOut = error instanceof Error && error.name === 'TimeoutError'
    return NextResponse.json(
      { error: timedOut ? 'upstream_timeout' : 'upstream_unreachable' },
      { status: timedOut ? 504 : 502 },
    )
  }
}
