import { getWebMessages, isRtlLanguage, isWebLocale } from '@snap3d/shared'
import { NextResponse, type NextRequest } from 'next/server'

import {
  INDEX_LOCALE,
  isPublicLocalizedPath,
  localizedPath,
  splitLocalePath,
} from './lib/locale-routing'
import { LOCALE_COOKIE, PREFERENCE_COOKIE_MAX_AGE, parseLocale } from './lib/preferences'

const API_BASE = (
  process.env.S3D_SERVER_API_BASE_URL ||
  process.env.NEXT_PUBLIC_S3D_CLIENT_API_BASE_URL ||
  'http://localhost:6037'
).replace(/\/+$/, '')

function localeCookieOptions() {
  return { path: '/', maxAge: PREFERENCE_COOKIE_MAX_AGE, sameSite: 'lax' as const }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * App Router 没有原生 410 helper；代理直接返回带状态码的轻量页面。
 * 客户端站内跳转仍由分享页自身渲染失效提示。
 */
function goneResponse(locale: string): NextResponse {
  const messages = getWebMessages(locale)
  const dir = isRtlLanguage(locale) ? 'rtl' : 'ltr'
  const title = escapeHtml(messages.shareRevokedTitle)
  const description = escapeHtml(messages.shareRevokedDesc)
  const back = escapeHtml(messages.shareBackHome)
  const html = `<!doctype html>
<html lang="${escapeHtml(locale)}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${title} · Snap3D</title>
<style>
html,body{margin:0;height:100%}
body{display:grid;place-items:center;background:#f4f6fa;color:#101828;font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:420px;padding:32px;text-align:center}
code{display:inline-block;margin-bottom:8px;color:#667085;font-size:13px;letter-spacing:.12em}
h1{margin:0 0 8px;font-size:26px}
p{margin:0 0 24px;color:#475467}
a{display:inline-block;padding:10px 18px;border-radius:10px;background:#2563eb;color:#fff;text-decoration:none}
</style>
</head>
<body><main><code>410</code><h1>${title}</h1><p>${description}</p><a href="/">${back}</a></main></body>
</html>`

  return new NextResponse(html, {
    status: 410,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex, nofollow',
    },
  })
}

/** 轻量查询分享状态；失败时不阻断正常渲染。 */
async function readShareStatus(token: string): Promise<number | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 1500)
  try {
    const response = await fetch(
      `${API_BASE}/v1/showcase/share/${encodeURIComponent(token)}/status`,
      { cache: 'no-store', signal: controller.signal },
    )
    return response.status
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function isDocumentRequest(request: NextRequest): boolean {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false
  const destination = request.headers.get('sec-fetch-dest')
  if (destination) return destination === 'document'
  return request.headers.get('accept')?.includes('text/html') ?? false
}

/**
 * 语言 URL 只作用于公开可索引页面：
 * - 默认语言（en-US）无前缀；`/en-US/*` 308 到无前缀地址；
 * - 其他语言 `/zh-CN/*` 重写到无前缀路由，并通过 `x-s3d-locale` 传给服务端；
 * - 分享页在渲染前查询状态，撤销/过期返回真实 410。
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const { locale, basePath } = splitLocalePath(pathname)

  const requestHeaders = new Headers(request.headers)
  requestHeaders.delete('x-s3d-locale')

  if (locale === INDEX_LOCALE) {
    const url = request.nextUrl.clone()
    url.pathname = basePath
    const response = NextResponse.redirect(url, 308)
    response.cookies.set(LOCALE_COOKIE, INDEX_LOCALE, localeCookieOptions())
    return response
  }

  // 已选择非默认语言的用户访问无前缀公开页时，补上语言前缀，避免 canonical 回退。
  if (!locale && isPublicLocalizedPath(basePath)) {
    const preferred = parseLocale(request.cookies.get(LOCALE_COOKIE)?.value)
    if (isWebLocale(preferred) && preferred !== INDEX_LOCALE) {
      const url = request.nextUrl.clone()
      url.pathname = localizedPath(preferred, basePath)
      const response = NextResponse.redirect(url, 307)
      response.headers.set('vary', 'Cookie')
      return response
    }
  }

  // 只对公开页面接受语言前缀；私有路径上的伪前缀按普通路径处理。
  const localized = locale && isPublicLocalizedPath(basePath)
  if (localized) {
    requestHeaders.set('x-s3d-locale', locale)
  }

  if (basePath.startsWith('/share/') && isDocumentRequest(request)) {
    const token = basePath.slice('/share/'.length).split('/')[0] ?? ''
    if (token) {
      const status = await readShareStatus(token)
      if (status === 410) {
        const messageLocale =
          localized && locale ? locale : parseLocale(request.cookies.get(LOCALE_COOKIE)?.value)
        const response = goneResponse(messageLocale)
        if (localized && locale) {
          response.cookies.set(LOCALE_COOKIE, locale, localeCookieOptions())
        }
        return response
      }
    }
  }

  if (!localized || !locale) {
    return NextResponse.next({ request: { headers: requestHeaders } })
  }

  const url = request.nextUrl.clone()
  url.pathname = basePath
  const response = NextResponse.rewrite(url, { request: { headers: requestHeaders } })
  response.cookies.set(LOCALE_COOKIE, locale, localeCookieOptions())
  return response
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|v1|.*\\..*).*)'],
}
