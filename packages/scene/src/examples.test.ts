import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { parseSceneV3 } from './migrate-v3'

/**
 * M5-6：交付样例必须能通过 v3 解析。
 *
 * `docs/examples/turntable-door.snap3d.json` 是转台 + 柜门 + 2 个相机切换的
 * 参考场景，也是 GLB/MP4 样例的唯一数据源；这里固定住它的合法性，避免
 * 后续字段演进悄悄破坏样例。
 */
describe('turntable-door example', () => {
  const file = join(__dirname, '../../../docs/examples/turntable-door.snap3d.json')
  const scene = JSON.parse(readFileSync(file, 'utf8')) as unknown

  it('通过 parseSceneV3 并包含关键帧与相机切换', () => {
    const parsed = parseSceneV3(scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    expect(parsed.data.schemaVersion).toBe(3)
    expect(parsed.data.animation?.duration).toBe(6)
    expect(parsed.data.animation?.tracks.map((track) => track.property)).toEqual([
      'rotation',
      'rotation',
    ])
    expect(parsed.data.animation?.cameraCuts?.length).toBe(2)
    const cameraIds = new Set(
      parsed.data.nodes.filter((node) => node.type === 'camera').map((node) => node.id),
    )
    for (const cut of parsed.data.animation?.cameraCuts ?? []) {
      expect(cameraIds.has(cut.cameraId)).toBe(true)
    }
  })
})
