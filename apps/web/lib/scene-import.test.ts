import { createDefaultScene } from '@snap3d/scene'
import { describe, expect, it } from 'vitest'

import { parseSceneImport, projectNameFromFile } from './scene-import'

describe('projectNameFromFile', () => {
  it('去掉 .snap3d 与旧版 .snap3d.json', () => {
    expect(projectNameFromFile('客厅.snap3d')).toBe('客厅')
    expect(projectNameFromFile('客厅.snap3d.json')).toBe('客厅')
    expect(projectNameFromFile('  demo.SNAP3D  ')).toBe('demo')
  })

  it('空名回退到 Snap3D', () => {
    expect(projectNameFromFile('.snap3d')).toBe('Snap3D')
  })
})

describe('parseSceneImport', () => {
  it('接受合法场景并迁移到 v3', () => {
    const scene = createDefaultScene({ projectType: 'appliance' })
    const result = parseSceneImport('washer.snap3d', JSON.stringify(scene))

    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.file.name).toBe('washer')
      expect(result.file.projectType).toBe('appliance')
      expect(result.file.nodeCount).toBe(scene.nodes.length)
      expect(result.file.scene.schemaVersion).toBe(3)
    }
  })

  it('拒绝非 JSON', () => {
    const result = parseSceneImport('bad.snap3d', 'not json')
    expect(result).toEqual({ ok: false, reason: 'json', detail: 'invalid-json' })
  })

  it('拒绝缺少 nodes 的结构', () => {
    const result = parseSceneImport('bad.snap3d', JSON.stringify({ schemaVersion: 3 }))
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.reason).toBe('schema')
  })
})
