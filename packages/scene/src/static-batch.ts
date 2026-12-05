import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * D13.4 静态合批：把同材质的多个网格按世界矩阵烘焙成一份几何。
 * 返回的几何独立于输入，调用方负责 dispose；输入缓存几何不被修改。
 */
export interface StaticBatchEntry {
  geometry: THREE.BufferGeometry
  matrix: THREE.Matrix4
}

export function mergeStaticGeometry(
  entries: readonly StaticBatchEntry[],
): THREE.BufferGeometry | null {
  if (entries.length < 2) return null

  const cloned: THREE.BufferGeometry[] = []
  const temporary: THREE.BufferGeometry[] = []
  try {
    for (const entry of entries) {
      const geometry = entry.geometry.clone()
      geometry.applyMatrix4(entry.matrix)
      cloned.push(geometry)
    }

    // Indexed / non-indexed 混合时 mergeGeometries 会拒绝；统一展开成三角形。
    const indexed = cloned.every((geometry) => geometry.index !== null)
    const normalized = indexed
      ? cloned
      : cloned.map((geometry) => {
          if (!geometry.index) return geometry
          const expanded = geometry.toNonIndexed()
          temporary.push(expanded)
          return expanded
        })

    const merged = mergeGeometries(normalized, false)
    if (!merged) return null
    merged.computeBoundingBox()
    merged.computeBoundingSphere()
    return merged
  } finally {
    for (const geometry of cloned) geometry.dispose()
    for (const geometry of temporary) geometry.dispose()
  }
}
