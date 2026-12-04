/**
 * 公开目录白名单读取。
 *
 * 语义必须区分“未配置”和“配置为空”：
 * - 字段缺失 / null / 非数组：null，表示不限制；
 * - 空数组：[]，表示全禁；
 * - 非空数组：返回去重后的 key 列表。
 *
 * 这里读取的是数据库原始 config，而不是 parseProjectTypeConfig 的结果，
 * 因为后者会用 default([]) 把“缺失”吞成空数组，丢失“不过滤”的语义。
 */
export type CatalogWhitelistKey = 'assetCategories' | 'materialKeys' | 'environmentKeys'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readAssetCategoryKey(value: unknown): string | null {
  if (typeof value === 'string') {
    const key = value.trim()
    return key || null
  }
  if (isRecord(value) && typeof value.key === 'string') {
    const key = value.key.trim()
    return key || null
  }
  return null
}

export function readCatalogWhitelist(config: unknown, key: CatalogWhitelistKey): string[] | null {
  if (!isRecord(config) || !Object.hasOwn(config, key)) return null

  const raw = config[key]
  if (raw === null || raw === undefined) return null
  if (!Array.isArray(raw)) return null

  const values =
    key === 'assetCategories'
      ? raw.map(readAssetCategoryKey).filter((value): value is string => value !== null)
      : raw
          .filter((value): value is string => typeof value === 'string')
          .map((value) => value.trim())
          .filter(Boolean)

  // 非空数组但没有任何合法 key，视为脏数据，回退到“不限制”，避免误清空目录。
  if (raw.length > 0 && values.length === 0) return null

  return [...new Set(values)]
}

/** 搜索词归一化：NFKC 把全角字母/数字/空格折成半角，再统一小写。 */
export function normalizeCatalogSearch(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase()
}

export const FULL_WIDTH_ASCII =
  '０１２３４５６７８９ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶＷＸＹＺａｂｃｄｅｆｇｈｉｊｋｌｍｎｏｐｑｒｓｔｕｖｗｘｙｚ'
export const HALF_WIDTH_ASCII = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
