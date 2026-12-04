import * as THREE from 'three'

import type { SceneMaterial } from '@snap3d/scene'
import type { MaterialTextures } from '@snap3d/scene'

/** 材质 side 枚举 → three 渲染面。缺省双面，兼容 B4 之前硬编码 DoubleSide 的视觉。 */
export function materialSide(material: SceneMaterial | undefined): THREE.Side {
  if (material?.side === 'front') return THREE.FrontSide
  if (material?.side === 'back') return THREE.BackSide
  return THREE.DoubleSide
}

/**
 * 透明排序只由不透明度与 alphaMap 决定；alphaTest 走裁剪，不强制 transparent，
 * 避免不透明植被/栏杆被排进透明队列。
 */
export function materialTransparent(
  material: SceneMaterial | undefined,
  textures: MaterialTextures,
): boolean {
  if ((material?.opacity ?? 1) < 1) return true
  return Boolean(textures.alphaMap) && (material?.alphaTest ?? 0) <= 0
}
