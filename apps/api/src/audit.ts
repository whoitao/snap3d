import type { AuditEntry, AuthStore } from './auth/store'

/**
 * 审计写入失败不阻断业务主流程，但必须留下服务端错误日志。
 * 高风险操作的可追溯性由调用点保证顺序：先落库，再返回成功。
 */
export async function recordAudit(
  store: Pick<AuthStore, 'writeAudit'>,
  entry: AuditEntry,
): Promise<void> {
  try {
    await store.writeAudit(entry)
  } catch (error) {
    console.error('[snap3d-api] failed to write audit log', error)
  }
}
