'use client'

import { useEffect, useState } from 'react'
import * as THREE from 'three'

import type { SceneMaterial } from '@snap3d/scene'

import { storageUrl } from '@/lib/storage'

export interface MaterialTextures {
  map?: THREE.Texture
  normalMap?: THREE.Texture
  roughnessMap?: THREE.Texture
}

const textureLoader = new THREE.TextureLoader()

type TextureSlot = keyof MaterialTextures

const SLOT_COLOR_SPACE: Record<TextureSlot, THREE.ColorSpace> = {
  map: THREE.SRGBColorSpace,
  normalMap: THREE.NoColorSpace,
  roughnessMap: THREE.NoColorSpace,
}

/**
 * 异步加载材质的 PBR 贴图（map / normalMap / roughnessMap），并配置平铺。
 * 不依赖 Suspense：加载期间材质以纯色渲染，加载完成后自动更新。
 */
export function useMaterialTextures(material: SceneMaterial | undefined): MaterialTextures {
  const mapUrl = storageUrl(material?.map ?? null)
  const normalUrl = storageUrl(material?.normalMap ?? null)
  const roughnessUrl = storageUrl(material?.roughnessMap ?? null)
  const repeatX = material?.mapRepeat?.[0] ?? 1
  const repeatY = material?.mapRepeat?.[1] ?? 1

  const [textures, setTextures] = useState<MaterialTextures>({})

  // 仅在贴图地址变化时（重新）加载；平铺变化不触发重新加载。
  useEffect(() => {
    let cancelled = false
    const current = textures

    const targets: Array<[TextureSlot, string]> = (
      [
        ['map', mapUrl],
        ['normalMap', normalUrl],
        ['roughnessMap', roughnessUrl],
      ] as Array<[TextureSlot, string | null]>
    ).filter((entry): entry is [TextureSlot, string] => typeof entry[1] === 'string')

    Promise.all(
      targets.map(async ([slot, url]) => {
        try {
          const texture = await textureLoader.loadAsync(url)
          texture.colorSpace = SLOT_COLOR_SPACE[slot]
          texture.wrapS = THREE.RepeatWrapping
          texture.wrapT = THREE.RepeatWrapping
          texture.repeat.set(repeatX, repeatY)
          texture.needsUpdate = true
          return [slot, texture] as const
        } catch {
          return null
        }
      }),
    ).then((results) => {
      if (cancelled) {
        for (const result of results) result?.[1].dispose()
        return
      }
      const next: MaterialTextures = {}
      for (const result of results) {
        if (result) next[result[0]] = result[1]
      }
      setTextures(next)
    })

    return () => {
      cancelled = true
      for (const slot of Object.keys(current) as TextureSlot[]) {
        current[slot]?.dispose()
      }
    }
    // 仅依赖地址；textures/repeat 故意不加入依赖以避免重复加载。
  }, [mapUrl, normalUrl, roughnessUrl])

  // 平铺变化时，仅更新已加载纹理的 repeat，不重新下载。
  useEffect(() => {
    for (const texture of Object.values(textures)) {
      texture.repeat.set(repeatX, repeatY)
      texture.needsUpdate = true
    }
  }, [textures, repeatX, repeatY])

  return textures
}
