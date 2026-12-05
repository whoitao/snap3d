import type { EditableGeometry } from '@snap3d/shared'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'

import {
  acquireCachedGeometry,
  clearGeometryCache,
  geometryCacheKey,
  geometryCacheSize,
  normalizeGeometryKey,
  releaseCachedGeometry,
} from './geometry-cache'

const flushMicrotasks = () => Promise.resolve()

function boxGeometry(): EditableGeometry {
  return {
    kind: 'primitive',
    shape: 'box',
    params: { width: 1, height: 2, depth: 3 },
  }
}

function procedural(): EditableGeometry {
  return {
    kind: 'procedural',
    shape: 'surfaceOfRevolution',
    profile: 'vase',
    params: { radius: 0.5, height: 1, radialSegments: 12, heightSegments: 8 },
  }
}

function build(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(1, 1, 1)
}

afterEach(() => {
  clearGeometryCache()
})

describe('normalizeGeometryKey', () => {
  it('参数键顺序不影响 key', () => {
    const a = { kind: 'primitive', shape: 'box', params: { width: 1, height: 2 } }
    const b = { params: { height: 2, width: 1 }, shape: 'box', kind: 'primitive' }
    expect(normalizeGeometryKey(a)).toBe(normalizeGeometryKey(b))
  })

  it('数组顺序仍然影响 key（uvRotation 等数组参数有语义）', () => {
    expect(normalizeGeometryKey({ a: [1, 2] })).not.toBe(normalizeGeometryKey({ a: [2, 1] }))
  })
})

describe('geometryCacheKey', () => {
  it('只有程序化曲面区分预览/全精度', () => {
    expect(geometryCacheKey(procedural(), { preview: true })).not.toBe(
      geometryCacheKey(procedural(), { preview: false }),
    )
    expect(geometryCacheKey(boxGeometry(), { preview: true })).toBe(
      geometryCacheKey(boxGeometry(), { preview: false }),
    )
  })

  it('相内容同参数得到同一个 key', () => {
    expect(geometryCacheKey(boxGeometry())).toBe(geometryCacheKey(boxGeometry()))
  })
})

describe('acquireCachedGeometry / releaseCachedGeometry', () => {
  it('相同参数复用同一份几何并累加引用', () => {
    const first = acquireCachedGeometry(boxGeometry(), {}, build)
    const second = acquireCachedGeometry(boxGeometry(), {}, build)

    expect(second.geometry).toBe(first.geometry)
    expect(second.refs).toBe(2)
    expect(geometryCacheSize()).toBe(1)
  })

  it('引用归零后延迟到微任务再销毁', async () => {
    let disposed = 0
    const entry = acquireCachedGeometry(boxGeometry(), {}, () => {
      const geometry = build()
      geometry.addEventListener('dispose', () => {
        disposed += 1
      })
      return geometry
    })

    releaseCachedGeometry(entry)
    expect(disposed).toBe(0)
    expect(geometryCacheSize()).toBe(1)

    await flushMicrotasks()
    expect(disposed).toBe(1)
    expect(geometryCacheSize()).toBe(0)
  })

  it('StrictMode 卸载后立刻再挂载不会销毁几何', async () => {
    let disposed = 0
    const buildTracked = () => {
      const geometry = build()
      geometry.addEventListener('dispose', () => {
        disposed += 1
      })
      return geometry
    }

    const first = acquireCachedGeometry(boxGeometry(), {}, buildTracked)
    releaseCachedGeometry(first)
    const second = acquireCachedGeometry(boxGeometry(), {}, buildTracked)

    await flushMicrotasks()
    expect(disposed).toBe(0)
    expect(second.geometry).toBe(first.geometry)
    expect(second.refs).toBe(1)
    expect(geometryCacheSize()).toBe(1)
  })

  it('重复 release 不会把引用减成负数或提前销毁', async () => {
    const entry = acquireCachedGeometry(boxGeometry(), {}, build)
    releaseCachedGeometry(entry)
    releaseCachedGeometry(entry)
    await flushMicrotasks()
    expect(geometryCacheSize()).toBe(0)
  })

  it('500 个同参数立方体只构建一份几何', () => {
    const entries = Array.from({ length: 500 }, () =>
      acquireCachedGeometry(boxGeometry(), {}, build),
    )
    expect(geometryCacheSize()).toBe(1)
    expect(new Set(entries.map((entry) => entry.geometry)).size).toBe(1)
    for (const entry of entries) releaseCachedGeometry(entry)
  })

  it('预览与全精度分开缓存', () => {
    const preview = acquireCachedGeometry(procedural(), { preview: true }, build)
    const full = acquireCachedGeometry(procedural(), { preview: false }, build)
    expect(preview.geometry).not.toBe(full.geometry)
    expect(geometryCacheSize()).toBe(2)
  })
})
