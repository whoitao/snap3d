import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { mergeStaticGeometry, type StaticBatchEntry } from './static-batch'

function translatedBox(x: number, indexed = true): StaticBatchEntry {
  const geometry = new THREE.BoxGeometry(1, 1, 1)
  const source = indexed ? geometry : geometry.toNonIndexed()
  if (!indexed) geometry.dispose()
  return { geometry: source, matrix: new THREE.Matrix4().makeTranslation(x, 0, 0) }
}

describe('mergeStaticGeometry', () => {
  it('少于两个条目时返回 null', () => {
    expect(mergeStaticGeometry([])).toBeNull()
    expect(mergeStaticGeometry([translatedBox(0)])).toBeNull()
  })

  it('按世界矩阵烘焙并保留包围盒', () => {
    const entries = [translatedBox(0), translatedBox(2)]
    const merged = mergeStaticGeometry(entries)
    expect(merged).not.toBeNull()

    const box = merged!.boundingBox!
    expect(box.min.x).toBeCloseTo(-0.5)
    expect(box.max.x).toBeCloseTo(2.5)
    expect(box.min.y).toBeCloseTo(-0.5)
    expect(box.max.y).toBeCloseTo(0.5)
    expect(merged!.attributes.position.count).toBe(48)
    expect(merged!.index).not.toBeNull()

    merged!.dispose()
  })

  it('索引与非索引几何混合时也能合并', () => {
    const merged = mergeStaticGeometry([translatedBox(0, true), translatedBox(3, false)])
    expect(merged).not.toBeNull()
    // 索引盒 24 顶点展开成 36 个非索引顶点，与非索引盒合并共 72 个。
    expect(merged!.attributes.position.count).toBe(72)
    expect(merged!.index).toBeNull()
    expect(merged!.boundingBox!.max.x).toBeCloseTo(3.5)

    merged!.dispose()
  })

  it('不修改输入几何', () => {
    const entries = [translatedBox(0), translatedBox(1)]
    const before = entries[0].geometry.boundingBox
    mergeStaticGeometry(entries)
    expect(entries[0].geometry.boundingBox).toBe(before)
    expect(entries[0].geometry.boundingBox).toBeNull()
  })
})
