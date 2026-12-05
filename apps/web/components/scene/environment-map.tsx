'use client'

import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js'

/**
 * D10.3：HDRI → PMREM 环境贴图。
 *
 * - 按 URL 缓存并引用计数；切换环境复用同一张贴图；
 * - StrictMode 双调用通过 pending Promise 去重，只生成一次；
 * - 引用归零后延迟 1s 再 dispose，给 StrictMode 的“卸载→再挂载”留缓冲。
 */
interface CacheEntry {
  texture: THREE.Texture
  refs: number
  disposeTimer: ReturnType<typeof setTimeout> | null
}

const cache = new Map<string, CacheEntry>()
const pending = new Map<string, Promise<THREE.Texture>>()

async function loadEnvironment(gl: THREE.WebGLRenderer, url: string): Promise<THREE.Texture> {
  const loader = new RGBELoader()
  const hdr = await loader.loadAsync(url)
  const pmrem = new THREE.PMREMGenerator(gl)
  try {
    hdr.mapping = THREE.EquirectangularReflectionMapping
    return pmrem.fromEquirectangular(hdr).texture
  } finally {
    hdr.dispose()
    pmrem.dispose()
  }
}

function acquire(gl: THREE.WebGLRenderer, url: string): Promise<THREE.Texture> {
  const existing = cache.get(url)
  if (existing) {
    if (existing.disposeTimer) {
      clearTimeout(existing.disposeTimer)
      existing.disposeTimer = null
    }
    existing.refs += 1
    return Promise.resolve(existing.texture)
  }

  let promise = pending.get(url)
  if (!promise) {
    promise = loadEnvironment(gl, url).then((texture) => {
      cache.set(url, { texture, refs: 0, disposeTimer: null })
      return texture
    })
    pending.set(url, promise)
  }

  return promise.then((texture) => {
    const entry = cache.get(url)
    if (entry) {
      if (entry.disposeTimer) {
        clearTimeout(entry.disposeTimer)
        entry.disposeTimer = null
      }
      entry.refs += 1
    }
    pending.delete(url)
    return texture
  })
}

function release(url: string) {
  const entry = cache.get(url)
  if (!entry) return
  entry.refs = Math.max(0, entry.refs - 1)
  if (entry.refs > 0) return
  entry.disposeTimer = setTimeout(() => {
    const current = cache.get(url)
    if (!current || current.refs > 0) return
    current.texture.dispose()
    cache.delete(url)
  }, 1000)
}

export interface EnvironmentMapProps {
  url: string
  intensity: number
  onError?: (url: string) => void
}

export function EnvironmentMap({ url, intensity, onError }: EnvironmentMapProps) {
  const gl = useThree((state) => state.gl)
  const scene = useThree((state) => state.scene)

  useEffect(() => {
    let active = true
    const previous = scene.environment

    acquire(gl, url)
      .then((texture) => {
        if (!active) return
        scene.environment = texture
        scene.environmentIntensity = intensity
      })
      .catch((error: unknown) => {
        console.warn(`[snap3d] 环境贴图加载失败：${url}`, error)
        if (active) onError?.(url)
      })

    return () => {
      active = false
      scene.environment = previous
      scene.environmentIntensity = 1
      release(url)
    }
    // intensity 单独同步，不触发重新加载。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, url])

  useEffect(() => {
    if (!scene.environment) return
    scene.environmentIntensity = intensity
  }, [scene, intensity])

  return null
}
