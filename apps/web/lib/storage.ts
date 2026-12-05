import { resolveStorageUrl } from '@snap3d/shared'
import type { Scene } from '@snap3d/scene'

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''
const STORAGE_BUCKET = process.env.NEXT_PUBLIC_STORAGE_BUCKET ?? 'snap3d'
const MODEL_STORAGE_BUCKET = process.env.NEXT_PUBLIC_MODEL_STORAGE_BUCKET ?? 'project-models'

/** 把数据库中的相对存储路径解析为可访问的公开 URL；绝对地址原样返回。 */
export function storageUrl(path: string | null | undefined): string | null {
  return resolveStorageUrl(path, SUPABASE_URL, STORAGE_BUCKET)
}

/** 导入模型在独立公开桶；与贴图 URL 解析共用同一套相对路径约定。 */
export function modelStorageUrl(path: string | null | undefined): string | null {
  return resolveStorageUrl(path, SUPABASE_URL, MODEL_STORAGE_BUCKET)
}

/**
 * 深拷贝场景并把所有材质的相对贴图路径解析为绝对 URL。
 * 用于 GLB 导出等直接消费 URL 的场景（不 mutate 原场景）。
 */
export function resolveSceneTextures(scene: Scene): Scene {
  return JSON.parse(
    JSON.stringify(scene, (key, value) => {
      if (
        typeof value === 'string' &&
        (key === 'map' ||
          key === 'normalMap' ||
          key === 'roughnessMap' ||
          key === 'aoMap' ||
          key === 'metalnessMap' ||
          key === 'emissiveMap' ||
          key === 'alphaMap')
      ) {
        return resolveStorageUrl(value, SUPABASE_URL, STORAGE_BUCKET) ?? value
      }
      return value
    }),
  ) as Scene
}
