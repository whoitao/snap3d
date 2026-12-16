'use client'

import { hasPhysicalMaterialParams } from '@snap3d/shared'
import type { SceneMaterial } from '@snap3d/scene'
import { applyMaterialProjection } from '@snap3d/scene'
import { useEffect, useRef } from 'react'
import * as THREE from 'three'

import { useMaterialTextures } from '@/components/use-material-textures'

import { materialSide, materialTransparent } from './material-appearance'

/**
 * 分享页/只读场景/编辑器共用的 PBR 材质；实例化与合批也复用它。
 * transparentOverride 用于批处理规划已经判定为不透明的分支，避免贴图异步加载后
 * 材质从批处理队列跳到透明队列。
 *
 * attach 供多材质槽使用（material-0/material-1…）；单材质传 material。
 *
 * M4：
 * - 材质声明了 physical 物性时自动切换 MeshPhysicalMaterial；
 * - `transmission={false}`（低/中质量档）用不透明度近似玻璃，避免额外 render target；
 * - `xray`/`wireframe` 是编辑器显示模式，只改渲染属性，不改材质数据。
 */
export function MeshMaterialView({
  material,
  envMapIntensity,
  transparentOverride,
  attach = 'material',
  transmission = true,
  xray = false,
  wireframe = false,
}: {
  material: SceneMaterial | undefined
  envMapIntensity?: number
  transparentOverride?: boolean
  attach?: string
  /** 是否真实启用 transmission；低/中质量档传 false。 */
  transmission?: boolean
  /** 编辑器 X-Ray 显示：半透明穿透。 */
  xray?: boolean
  /** 编辑器线框显示。 */
  wireframe?: boolean
}) {
  const textures = useMaterialTextures(material)
  const baseTransparent = transparentOverride ?? materialTransparent(material, textures)
  const materialRef = useRef<THREE.MeshStandardMaterial>(null)
  const flatShading = material?.flatShading ?? false
  const previousFlatShading = useRef(flatShading)
  const projection = material?.projection ?? 'uv'
  const projectionScale = material?.projectionScale ?? 1
  const physical = material ? hasPhysicalMaterialParams(material) : false
  const rawTransmission = material?.transmission ?? 0
  const transmissionValue = physical && transmission ? rawTransmission : 0
  // 低/中档：用不透明度近似玻璃。
  const approximated = rawTransmission > 0 && !transmission
  const approximatedOpacity = approximated
    ? Math.min(material?.opacity ?? 1, 1 - Math.min(0.9, rawTransmission * 0.75))
    : (material?.opacity ?? 1)
  const opacity = xray ? Math.min(0.3, approximatedOpacity) : approximatedOpacity
  const transparent = baseTransparent || transmissionValue > 0 || approximated

  useEffect(() => {
    if (materialRef.current) materialRef.current.needsUpdate = true
  }, [textures, physical])

  useEffect(() => {
    if (materialRef.current) {
      applyMaterialProjection(materialRef.current, projection, projectionScale)
    }
  }, [projection, projectionScale, textures, physical])

  useEffect(() => {
    if (previousFlatShading.current === flatShading) return
    previousFlatShading.current = flatShading
    if (materialRef.current) materialRef.current.needsUpdate = true
  }, [flatShading])

  const common = {
    attach,
    color: material?.baseColor ?? '#c9ced6',
    map: textures.map ?? null,
    normalMap: textures.normalMap ?? null,
    normalScale: material?.normalScale ?? ([1, 1] as [number, number]),
    roughnessMap: textures.roughnessMap ?? null,
    aoMap: textures.aoMap ?? null,
    metalnessMap: textures.metalnessMap ?? null,
    emissiveMap: textures.emissiveMap ?? null,
    alphaMap: textures.alphaMap ?? null,
    metalness: material?.metalness ?? 0.1,
    roughness: material?.roughness ?? 0.6,
    opacity,
    transparent,
    emissive: material?.emissive ?? '#000000',
    emissiveIntensity: material?.emissiveIntensity ?? 0,
    flatShading: material?.flatShading ?? false,
    alphaTest: material?.alphaTest ?? 0,
    side: materialSide(material),
    depthWrite: !transparent && !xray,
    envMapIntensity: envMapIntensity ?? 1,
    wireframe,
    ...(xray ? { depthTest: true } : {}),
  } as const

  if (physical) {
    return (
      <meshPhysicalMaterial
        {...common}
        ref={materialRef as unknown as React.Ref<THREE.MeshPhysicalMaterial>}
        clearcoat={material?.clearcoat ?? 0}
        clearcoatRoughness={material?.clearcoatRoughness ?? 0}
        transmission={transmissionValue}
        thickness={material?.thickness ?? 0}
        ior={material?.ior ?? 1.5}
        sheen={material?.sheen ?? 0}
        sheenRoughness={material?.sheenRoughness ?? 0.5}
        sheenColor={material?.sheenColor ?? '#ffffff'}
        iridescence={material?.iridescence ?? 0}
        iridescenceIOR={material?.iridescenceIOR ?? 1.3}
        anisotropy={material?.anisotropy ?? 0}
        anisotropyRotation={THREE.MathUtils.degToRad(material?.anisotropyRotation ?? 0)}
      />
    )
  }

  return <meshStandardMaterial {...common} ref={materialRef} />
}
