'use client'

import * as THREE from 'three'

export interface TextureVariantRequest {
  url: string
  colorSpace: THREE.ColorSpace
  repeat: readonly [number, number]
  offset: readonly [number, number]
  /** 角度（度），与材质 JSON 保持一致。 */
  rotation: number
}

export interface AcquiredTexture {
  /** 加载失败时 resolve 为 null，不抛异常，调用方用纯色兜底。 */
  promise: Promise<THREE.Texture | null>
  release: () => void
}

interface ImageEntry {
  promise: Promise<THREE.Texture>
  refs: number
}

interface VariantEntry {
  refs: number
  texture: THREE.Texture | null
  promise: Promise<THREE.Texture | null>
}

type TextureLoaderFn = (url: string) => Promise<THREE.Texture>

function variantKey(request: TextureVariantRequest): string {
  return JSON.stringify([
    request.url,
    request.colorSpace,
    request.repeat[0],
    request.repeat[1],
    request.offset[0],
    request.offset[1],
    request.rotation,
  ])
}

/**
 * URL 级材质贴图缓存（B4）。
 *
 * - 网络层按 URL 去重：同一 URL 不同通道/变换共享一次图片加载；
 * - GPU 层按“URL + 颜色空间 + UV 变换”共享：相同参数的多节点只保留 1 个纹理；
 * - 引用计数归零立即 dispose 纹理并移出缓存，图片对象交给浏览器缓存；
 * - 不做 Suspense，异步完成后由 hook 更新组件。
 */
export function createMaterialTextureCache(load: TextureLoaderFn) {
  const images = new Map<string, ImageEntry>()
  const variants = new Map<string, VariantEntry>()

  const acquireImage = (url: string): ImageEntry => {
    const existing = images.get(url)
    if (existing) {
      existing.refs += 1
      return existing
    }

    const entry: ImageEntry = {
      refs: 1,
      promise: Promise.resolve().then(() => load(url)),
    }
    // 先挂一个空 catch，避免无人 await 时出现 unhandled rejection。
    entry.promise.catch(() => {})
    images.set(url, entry)
    return entry
  }

  const releaseImage = (url: string) => {
    const entry = images.get(url)
    if (!entry) return
    entry.refs -= 1
    if (entry.refs > 0) return

    images.delete(url)
    entry.promise.then((texture) => texture.dispose()).catch(() => {})
  }

  const acquire = (request: TextureVariantRequest): AcquiredTexture => {
    const key = variantKey(request)
    const existing = variants.get(key)
    if (existing) {
      existing.refs += 1
      return {
        promise: existing.promise,
        release: () => release(key),
      }
    }

    const image = acquireImage(request.url)
    const entry: VariantEntry = {
      refs: 1,
      texture: null,
      promise: Promise.resolve(null),
    }

    entry.promise = image.promise
      .then((base) => {
        // 加载期间所有引用已释放：不再创建 GPU 纹理。
        if (entry.refs <= 0) return null

        const texture = base.clone()
        texture.colorSpace = request.colorSpace
        texture.wrapS = THREE.RepeatWrapping
        texture.wrapT = THREE.RepeatWrapping
        texture.repeat.set(request.repeat[0], request.repeat[1])
        texture.offset.set(request.offset[0], request.offset[1])
        texture.center.set(0.5, 0.5)
        texture.rotation = THREE.MathUtils.degToRad(request.rotation)
        texture.needsUpdate = true
        entry.texture = texture
        return texture
      })
      .catch(() => null)
    entry.promise.catch(() => {})

    variants.set(key, entry)

    return {
      promise: entry.promise,
      release: () => release(key),
    }
  }

  const release = (key: string) => {
    const entry = variants.get(key)
    if (!entry) return

    entry.refs -= 1
    if (entry.refs > 0) return

    variants.delete(key)
    entry.texture?.dispose()
    entry.texture = null
    releaseImage(requestUrlOf(key))
  }

  return {
    acquire,
    /** 测试与调试用：当前仍在引用中的图片 URL 与纹理变体数量。 */
    getStats: () => ({ images: images.size, textures: variants.size }),
  }
}

function requestUrlOf(key: string): string {
  try {
    const parsed = JSON.parse(key) as [string]
    return parsed[0]
  } catch {
    return ''
  }
}

const textureLoader = new THREE.TextureLoader()

export const materialTextureCache = createMaterialTextureCache((url) =>
  textureLoader.loadAsync(url),
)
