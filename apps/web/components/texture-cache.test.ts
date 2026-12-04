import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

import { createMaterialTextureCache } from './texture-cache'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function makeTexture() {
  const texture = new THREE.Texture()
  texture.dispose = vi.fn()
  return texture
}

const BASE_REQUEST = {
  url: 'textures/a.png',
  colorSpace: THREE.SRGBColorSpace,
  repeat: [2, 3] as const,
  offset: [0.1, 0.2] as const,
  rotation: 45,
}

describe('createMaterialTextureCache', () => {
  it('同一 URL + 同一变换只加载一次，并被多个节点共享', async () => {
    const disposeSpy = vi.spyOn(THREE.Texture.prototype, 'dispose')
    const base = makeTexture()
    const load = vi.fn(async () => base)
    const cache = createMaterialTextureCache(load)

    const leases = Array.from({ length: 50 }, () => cache.acquire(BASE_REQUEST))
    const textures = await Promise.all(leases.map((lease) => lease.promise))

    expect(load).toHaveBeenCalledTimes(1)
    expect(cache.getStats()).toEqual({ images: 1, textures: 1 })
    expect(new Set(textures).size).toBe(1)
    expect(textures[0]?.repeat.x).toBe(2)
    expect(textures[0]?.repeat.y).toBe(3)
    expect(textures[0]?.rotation).toBeCloseTo(Math.PI / 4)

    for (const lease of leases) lease.release()
    expect(cache.getStats()).toEqual({ images: 0, textures: 0 })
    expect(disposeSpy).toHaveBeenCalled()
    disposeSpy.mockRestore()
  })

  it('引用归零后再次获取会重新加载，不复用已释放的纹理', async () => {
    const load = vi.fn(async () => makeTexture())
    const cache = createMaterialTextureCache(load)

    const first = cache.acquire(BASE_REQUEST)
    const firstTexture = await first.promise
    first.release()

    const second = cache.acquire(BASE_REQUEST)
    const secondTexture = await second.promise

    expect(load).toHaveBeenCalledTimes(2)
    expect(secondTexture).not.toBe(firstTexture)
    second.release()
  })

  it('同一 URL 的不同 UV 变换共享一次图片加载但生成不同纹理', async () => {
    const load = vi.fn(async () => makeTexture())
    const cache = createMaterialTextureCache(load)

    const a = cache.acquire(BASE_REQUEST)
    const b = cache.acquire({ ...BASE_REQUEST, repeat: [1, 1] as const })
    const [textureA, textureB] = await Promise.all([a.promise, b.promise])

    expect(load).toHaveBeenCalledTimes(1)
    expect(cache.getStats()).toEqual({ images: 1, textures: 2 })
    expect(textureA).not.toBe(textureB)

    a.release()
    b.release()
    expect(cache.getStats()).toEqual({ images: 0, textures: 0 })
  })

  it('加载完成前全部释放则不创建 GPU 纹理', async () => {
    const pending = deferred<THREE.Texture>()
    const cache = createMaterialTextureCache(() => pending.promise)

    const lease = cache.acquire(BASE_REQUEST)
    lease.release()

    const base = makeTexture()
    pending.resolve(base)
    await Promise.resolve()
    await Promise.resolve()

    expect(await lease.promise).toBeNull()
    expect(cache.getStats()).toEqual({ images: 0, textures: 0 })
    expect(base.dispose).toHaveBeenCalledTimes(1)
  })

  it('反复进出材质 20 次后引用与缓存都归零', async () => {
    const load = vi.fn(async () => makeTexture())
    const cache = createMaterialTextureCache(load)

    for (let index = 0; index < 20; index += 1) {
      const lease = cache.acquire(BASE_REQUEST)
      await lease.promise
      expect(cache.getStats()).toEqual({ images: 1, textures: 1 })
      lease.release()
      expect(cache.getStats()).toEqual({ images: 0, textures: 0 })
    }

    expect(load).toHaveBeenCalledTimes(20)
  })

  it('加载失败时 resolve 为 null，不抛出', async () => {
    const cache = createMaterialTextureCache(async () => {
      throw new Error('network')
    })

    const lease = cache.acquire(BASE_REQUEST)
    await expect(lease.promise).resolves.toBeNull()
    lease.release()
    expect(cache.getStats()).toEqual({ images: 0, textures: 0 })
  })
})
