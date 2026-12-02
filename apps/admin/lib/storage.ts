import { resolveStorageUrl } from '@snap3d/shared'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const STORAGE_BUCKET = process.env.NEXT_PUBLIC_STORAGE_BUCKET ?? 'snap3d'

/** 把数据库中的相对存储路径解析为可访问的公开 URL；绝对地址原样返回。 */
export function storageUrl(path: string | null | undefined): string | null {
  return resolveStorageUrl(path, SUPABASE_URL, STORAGE_BUCKET)
}
