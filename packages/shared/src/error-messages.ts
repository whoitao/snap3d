import { ERROR_CODES, type ErrorCode } from './errors'
import { DEFAULT_LOCALE, type Locale } from './messages'

const ERROR_MESSAGES: Record<ErrorCode, Record<Locale, string>> = {
  [ERROR_CODES.VALIDATION_FAILED]: {
    'zh-CN': '请求参数不合法',
    'en-US': 'Invalid request parameters',
  },
  [ERROR_CODES.UNAUTHORIZED]: {
    'zh-CN': '请先登录',
    'en-US': 'Please sign in first',
  },
  [ERROR_CODES.FORBIDDEN]: {
    'zh-CN': '没有权限执行该操作',
    'en-US': 'You do not have permission to perform this action',
  },
  [ERROR_CODES.NOT_FOUND]: {
    'zh-CN': '请求的资源不存在',
    'en-US': 'The requested resource was not found',
  },
  [ERROR_CODES.INVALID_STATE]: {
    'zh-CN': '当前状态不允许该操作',
    'en-US': 'The current state does not allow this action',
  },
  [ERROR_CODES.REVISION_MISMATCH]: {
    'zh-CN': '项目已在其他位置更新，请刷新后重试',
    'en-US': 'The project was updated elsewhere. Refresh and try again.',
  },
  [ERROR_CODES.SCENE_SHRINK_BLOCKED]: {
    'zh-CN': '场景规模会大幅缩小，已阻止覆盖；确认删除请显式允许后重试',
    'en-US':
      'This save would drastically shrink the scene and was blocked. Confirm the deletion and retry with explicit permission.',
  },
  [ERROR_CODES.UPGRADE_REQUIRED]: {
    'zh-CN': '当前客户端不支持该场景的新能力，请刷新或升级后重试',
    'en-US':
      'This client does not support the scene capabilities. Refresh or upgrade the client and try again.',
  },
  [ERROR_CODES.SHARE_REVOKED]: {
    'zh-CN': '分享链接已失效',
    'en-US': 'This share link is no longer available',
  },
  [ERROR_CODES.SCENE_TOO_LARGE]: {
    'zh-CN': '场景超出大小或节点上限',
    'en-US': 'The scene exceeds the size or node limit',
  },
  [ERROR_CODES.UNSUPPORTED_FORMAT]: {
    'zh-CN': '不支持该导出格式',
    'en-US': 'This export format is not supported',
  },
  [ERROR_CODES.QUOTA_EXCEEDED]: {
    'zh-CN': '项目数量或存储空间已用尽',
    'en-US': 'Project or storage quota has been reached',
  },
  [ERROR_CODES.SCENE_BUDGET_EXCEEDED]: {
    'zh-CN': '场景超出项目预算限制',
    'en-US': 'The scene exceeds the project budget limits',
  },
  [ERROR_CODES.RATE_LIMITED]: {
    'zh-CN': '请求过于频繁，请稍后再试',
    'en-US': 'Too many requests. Please try again later.',
  },
  [ERROR_CODES.INTERNAL_ERROR]: {
    'zh-CN': '服务暂时不可用，请稍后重试',
    'en-US': 'The service is temporarily unavailable',
  },
  [ERROR_CODES.EXPORT_FAILED]: {
    'zh-CN': '导出失败，请重试',
    'en-US': 'Export failed. Please try again.',
  },
}

export function getErrorMessage(code: ErrorCode, locale: Locale = DEFAULT_LOCALE): string {
  return ERROR_MESSAGES[code][locale]
}
