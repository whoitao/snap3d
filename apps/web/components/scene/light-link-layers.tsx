'use client'

import { LIGHT_LINK_LAYER, resolveLightLinks, type Scene } from '@snap3d/scene'
import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import * as THREE from 'three'

/**
 * M4-2：灯光链接运行时（Object3D.layers）。
 *
 * - 默认层 0：未配置链接的灯光与全部对象；
 * - 链接层 1：配置了 `linkNodeIds/linkCollectionIds` 的灯光只放在层 1，
 *   被链接的对象同时启用层 0 + 层 1，因此仍受其它灯影响；
 * - 每次场景变化重算，未链接时清除层 1，避免残留。
 */
export function LightLinkLayers({ scene }: { scene: Scene }) {
  const three = useThree((state) => state.scene)
  const camera = useThree((state) => state.camera)

  useEffect(() => {
    const links = resolveLightLinks(scene)
    camera.layers.enable(LIGHT_LINK_LAYER)

    const linkedNodeIds = new Set<string>()
    for (const ids of links.values()) for (const id of ids) linkedNodeIds.add(id)

    three.traverse((object) => {
      const nodeId = object.userData?.nodeId
      object.layers.set(0)
      if (typeof nodeId !== 'string') return
      if (object instanceof THREE.Light) {
        if (links.has(nodeId)) object.layers.set(LIGHT_LINK_LAYER)
        return
      }
      if (linkedNodeIds.has(nodeId)) object.layers.enable(LIGHT_LINK_LAYER)
    })
  }, [camera, scene, three])

  return null
}
