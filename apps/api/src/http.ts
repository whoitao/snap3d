import {
  ERROR_CODES,
  errorResponse,
  resolveLocale,
  type ErrorCode,
  type SceneBudgetFailureDetail,
} from '@snap3d/shared'
import type { Context } from 'hono'
import type { ZodType } from 'zod'

import type { AppEnv } from './types'

export type AppContext = Context<AppEnv>

export type FailureStatus = 400 | 401 | 403 | 404 | 409 | 410 | 413 | 415 | 422 | 429 | 500 | 503

export function fail(
  c: AppContext,
  code: ErrorCode,
  status: FailureStatus,
  message?: string,
  fields?: Record<string, string>,
  budget?: SceneBudgetFailureDetail,
) {
  const locale = resolveLocale(c.req.header('accept-language'))
  return c.json(errorResponse(code, { locale, message, fields, budget }), status)
}

export type ParsedBody<T> =
  | { ok: true; data: T; raw: unknown }
  | { ok: false; message: string; fields?: Record<string, string> }

/** 统一解析 JSON 并做 Zod 校验；失败返回首个错误摘要与全部字段级错误。 */
export async function readJson<T>(c: AppContext, schema: ZodType<T>): Promise<ParsedBody<T>> {
  let raw: unknown

  try {
    raw = await c.req.json()
  } catch {
    return { ok: false, message: '请求体必须是合法 JSON' }
  }

  const parsed = schema.safeParse(raw)

  if (!parsed.success) {
    const fields: Record<string, string> = {}

    for (const issue of parsed.error.issues) {
      const key = issue.path.length > 0 ? issue.path.join('.') : '_'
      if (!fields[key]) fields[key] = issue.message
    }

    const issue = parsed.error.issues[0]
    const path = issue?.path.join('.') ?? ''
    return {
      ok: false,
      message: path ? `${path}: ${issue.message}` : (issue?.message ?? '参数不合法'),
      fields,
    }
  }

  return { ok: true, data: parsed.data, raw }
}

export function readClientIp(c: AppContext): string {
  const forwarded = c.req.header('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown'
  return c.req.header('x-real-ip') ?? 'unknown'
}

/**
 * 同一名称的 Cookie 可能并存（迁移父域前遗留的 host-only 与新的父域 Cookie）。
 * Hono 的 getCookie 只取第一个，旧值会遮挡新值导致 CSRF 校验失败，这里读取全部候选值。
 */
export function readCookieValues(c: AppContext, name: string): string[] {
  const header = c.req.header('cookie')
  if (!header) return []

  const values: string[] = []
  for (const pair of header.split(';')) {
    const separator = pair.indexOf('=')
    if (separator === -1) continue
    if (pair.slice(0, separator).trim() !== name) continue
    values.push(pair.slice(separator + 1).trim())
  }

  return values
}

export function unauthenticated(c: AppContext) {
  return fail(c, ERROR_CODES.UNAUTHORIZED, 401)
}

export function forbidden(c: AppContext) {
  return fail(c, ERROR_CODES.FORBIDDEN, 403)
}
