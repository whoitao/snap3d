'use client'

import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

import { resolveTextureTransform, type TextureChannel } from '@snap3d/shared'
import type { SceneMaterial } from '@snap3d/scene'
import type { MaterialTextures } from '@snap3d/scene'

import { storageUrl } from '@/lib/storage'

import { materialTextureCache } from './texture-cache'

const SLOTS: Array<{ channel: TextureChannel; colorSpace: THREE.ColorSpace }> = [
  { channel: 'map', colorSpace: THREE.SRGBColorSpace },
  { channel: 'normalMap', colorSpace: THREE.NoColorSpace },
  { channel: 'roughnessMap', colorSpace: THREE.NoColorSpace },
  { channel: 'aoMap', colorSpace: THREE.NoColorSpace },
  { channel: 'metalnessMap', colorSpace: THREE.NoColorSpace },
  { channel: 'emissiveMap', colorSpace: THREE.SRGBColorSpace },
  { channel: 'alphaMap', colorSpace: THREE.NoColorSpace },
]

/**
 * 异步加载材质的 PBR 贴图，并在 URL 级缓存中复用（B4）。
 * 加载期间材质以纯色渲染；变换变化不重新下载图片，但会切换纹理变体。
 */
export function useMaterialTextures(material: SceneMaterial | undefined): MaterialTextures {
  const signature = material
    ? JSON.stringify(
        SLOTS.map(({ channel, colorSpace }) => {
          const transform = resolveTextureTransform(material, channel)
          return [
            channel,
            storageUrl(material[channel]),
            colorSpace,
            transform.repeat,
            transform.offset,
            transform.rotation,
          ]
        }),
      )
    : ''

  const [textures, setTextures] = useState<MaterialTextures>({})
  // 材质对象引用会随 store 更新变化，但贴图是否重载只取决于 signature；
  // 用 ref 读取最新材质，避免把 material 放进依赖导致重复下载。
  const materialRef = useRef(material)
  materialRef.current = material

  useEffect(() => {
    const current = materialRef.current
    if (!current) {
      setTextures({})
      return
    }

    let active = true
    const leases = SLOTS.map(({ channel, colorSpace }) => {
      const url = storageUrl(current[channel])
      if (!url) return null

      const transform = resolveTextureTransform(current, channel)
      return {
        channel,
        lease: materialTextureCache.acquire({
          url,
          colorSpace,
          repeat: transform.repeat,
          offset: transform.offset,
          rotation: transform.rotation,
        }),
      }
    }).filter((item): item is NonNullable<typeof item> => item !== null)

    // 变换切换时先清空，避免材质继续采样已释放的旧纹理。
    setTextures({})

    const commit = (channel: TextureChannel, texture: THREE.Texture | null) => {
      if (!active || !texture) return
      setTextures((previous) => ({ ...previous, [channel]: texture }))
    }

    /**
     * M4-6 渐进加载：baseColor（map）优先，先让物体带上主色贴图，
     * 其余细节通道（法线/粗糙度/AO/金属度/自发光/透明）随后逐个补齐。
     * 这样首屏不再等全部贴图就绪才显示贴图，整体仍走同一缓存与租约。
     */
    for (const item of leases) {
      if (item.channel === 'map') {
        void item.lease.promise.then((texture) => commit('map', texture))
      }
    }
    for (const item of leases) {
      if (item.channel === 'map') continue
      void item.lease.promise.then((texture) => commit(item.channel, texture))
    }

    return () => {
      active = false
      for (const item of leases) item.lease.release()
    }
    // signature 已覆盖全部贴图地址、颜色空间与 UV 变换。
  }, [signature])

  return textures
}
