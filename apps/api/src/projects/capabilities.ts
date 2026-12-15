import { ERROR_CODES } from '@snap3d/shared'
import {
  CLIENT_CAPABILITIES_HEADER,
  missingCapabilities,
  readClientCapabilities,
  requiredCapabilities,
} from '@snap3d/scene'

import { fail, type AppContext } from '../http'

/**
 * M0-3：写入前的能力协商。
 *
 * 返回 null 表示客户端声明覆盖了场景所需能力，可以继续走 Zod/迁移/预算；
 * 返回 Response 表示必须立即 409，且不得产生任何写入或副作用。
 *
 * 只读取原始 JSON 的 scene，不使用 Zod 解析后的对象：strictObject 会先
 * 丢掉未知字段，届时再检测就永远看不到新能力了。
 */
export function rejectMissingSceneCapabilities(
  c: AppContext,
  scene: unknown,
  declaredHeader = c.req.header(CLIENT_CAPABILITIES_HEADER),
) {
  const required = requiredCapabilities(scene)
  if (required.length === 0) return null

  const declared = readClientCapabilities(declaredHeader)
  const missing = missingCapabilities(required, declared)
  if (missing.length === 0) return null

  return fail(
    c,
    ERROR_CODES.UPGRADE_REQUIRED,
    409,
    `当前客户端不支持场景能力：${missing.join(', ')}；请刷新或升级后重试`,
    { scene: `缺少场景能力：${missing.join(', ')}` },
  )
}

/** 从原始请求体里取 scene；create/save/restore 共用。 */
export function readRawScene(raw: unknown): unknown {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  return (raw as { scene?: unknown }).scene
}
