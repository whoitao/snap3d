'use client'

import type { SceneMaterial } from '@snap3d/scene'
import { applyMaterialProjection } from '@snap3d/scene'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

import { useMaterialTextures } from '@/components/use-material-textures'

import { materialSide, materialTransparent } from './material-appearance'

/**
 * 分享页/只读场景共用的 PBR 材质；实例化与合批也复用它。
 * transparentOverride 用于批处理规划已经判定为不透明的分支，避免贴图异步加载后
 * 材质从批处理队列跳到透明队列。
 *
 * attach 供多材质槽使用（material-0/material-1…）；单材质传 material。
 */
export function MeshMaterialView({
  material,
  envMapIntensity,
  transparentOverride,
  attach = 'material',
}: {
  material: SceneMaterial | undefined
  envMapIntensity?: number
  transparentOverride?: boolean
  attach?: string
}) {
  const textures = useMaterialTextures(material)
  const transparent = transparentOverride ?? materialTransparent(material, textures)
  const materialRef = useRef<THREE.MeshStandardMaterial>(null)
  const flatShading = material?.flatShading ?? false
  const previousFlatShading = useRef(flatShading)
  const projection = material?.projection ?? 'uv'
  const projectionScale = material?.projectionScale ?? 1

  useEffect(() => {
    if (materialRef.current) materialRef.current.needsUpdate = true
  }, [textures])

  useEffect(() => {
    if (materialRef.current) {
      applyMaterialProjection(materialRef.current, projection, projectionScale)
    }
  }, [projection, projectionScale, textures])

  useEffect(() => {
    if (previousFlatShading.current === flatShading) return
    previousFlatShading.current = flatShading
    if (materialRef.current) materialRef.current.needsUpdate = true
  }, [flatShading])

  return (
    <meshStandardMaterial
      ref={materialRef}
      attach={attach}
      color={material?.baseColor ?? '#c9ced6'}
      map={textures.map ?? null}
      normalMap={textures.normalMap ?? null}
      normalScale={material?.normalScale ?? ([1, 1] as [number, number])}
      roughnessMap={textures.roughnessMap ?? null}
      aoMap={textures.aoMap ?? null}
      metalnessMap={textures.metalnessMap ?? null}
      emissiveMap={textures.emissiveMap ?? null}
      alphaMap={textures.alphaMap ?? null}
      metalness={material?.metalness ?? 0.1}
      roughness={material?.roughness ?? 0.6}
      opacity={material?.opacity ?? 1}
      transparent={transparent}
      emissive={material?.emissive ?? '#000000'}
      emissiveIntensity={material?.emissiveIntensity ?? 0}
      flatShading={material?.flatShading ?? false}
      alphaTest={material?.alphaTest ?? 0}
      side={materialSide(material)}
      depthWrite={!transparent}
      envMapIntensity={envMapIntensity ?? 1}
    />
  )
}
