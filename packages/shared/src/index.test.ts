import { describe, expect, it } from 'vitest'

import {
  ADMIN_PAGES,
  ERROR_CODES,
  ERROR_HTTP_STATUS,
  FOUNDATION_ADMIN_PROFILE,
  getAdminMessages,
  resolveLocale,
  successResponse,
  visibleAdminPages,
} from './index'

describe('shared contracts', () => {
  it('解析语言标签并回退默认语言', () => {
    expect(resolveLocale('en-US,en;q=0.9')).toBe('en-US')
    expect(resolveLocale('zh-TW')).toBe('zh-CN')
    expect(resolveLocale('fr-FR')).toBe('zh-CN')
  })

  it('成功响应保持统一四字段结构', () => {
    const response = successResponse({ ok: true }, 1)
    expect(response).toEqual({ code: 0, message: 'success', data: { ok: true }, timestamp: 1 })
  })

  it('错误码映射到 HTTP 状态', () => {
    expect(ERROR_HTTP_STATUS[ERROR_CODES.REVISION_MISMATCH]).toBe(409)
    expect(ERROR_HTTP_STATUS[ERROR_CODES.SHARE_REVOKED]).toBe(410)
    expect(ERROR_HTTP_STATUS[ERROR_CODES.QUOTA_EXCEEDED]).toBe(422)
  })

  it('Admin 页面都有唯一路由与文案', () => {
    expect(ADMIN_PAGES.length).toBeGreaterThanOrEqual(7)
    expect(new Set(ADMIN_PAGES.map((page) => page.route)).size).toBe(ADMIN_PAGES.length)
    expect(getAdminMessages('en-US').navDashboard).toBe('Overview')
  })

  it('超级管理员可见全部导航', () => {
    expect(visibleAdminPages(FOUNDATION_ADMIN_PROFILE.permissions)).toHaveLength(ADMIN_PAGES.length)
    expect(visibleAdminPages([])).toHaveLength(0)
  })
})
