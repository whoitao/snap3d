import type { FormInstance } from 'antd'

/** 把 API 返回的 `config.exportDefaults.format` 字段错误映射回 antd 表单。 */
export function applyFieldErrors(
  form: FormInstance,
  fields: Record<string, string> | undefined,
): void {
  if (!fields) return

  const entries = Object.entries(fields).map(([name, message]) => ({
    name: toNamePath(name),
    errors: [message],
  }))

  if (entries.length > 0) form.setFields(entries)
}

function toNamePath(name: string): (string | number)[] {
  return name.split('.').map((segment) => (/^\d+$/.test(segment) ? Number(segment) : segment))
}

/** JSON 文本解析失败时返回可直接展示给用户的错误。 */
export function parseJsonText(
  raw: string,
): { ok: true; value: unknown } | { ok: false; message: string } {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: true, value: {} }

  try {
    return { ok: true, value: JSON.parse(trimmed) as unknown }
  } catch {
    return { ok: false, message: 'JSON 格式不正确' }
  }
}
