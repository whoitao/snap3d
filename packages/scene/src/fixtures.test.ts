import { readFileSync } from 'node:fs'

import { validateBytes } from 'gltf-validator'
import { describe, expect, it } from 'vitest'

import { parseModelFile } from './importers'
import { sceneSchema, sceneLegacySchema } from './schema'
import { sceneV3Schema } from './schema-v3'
import {
  createBooleanSceneFixture,
  createLargeSceneFixture,
  createMaterialSlotsSceneFixture,
  createSceneV1Fixture,
  createSceneV2Fixture,
  createSceneV3Fixture,
} from './__fixtures__/scenes'
import { requiredCapabilities } from './capabilities'

function fixtureBytes(fileName: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`./__fixtures__/${fileName}`, import.meta.url)))
}

describe('M0-6 · 场景与模型夹具', () => {
  it('v1/v2 夹具通过 legacy schema，v3 夹具通过 v3 schema', () => {
    expect(sceneLegacySchema.parse(createSceneV1Fixture()).schemaVersion).toBe(1)
    expect(sceneSchema.parse(createSceneV2Fixture()).schemaVersion).toBe(2)
    expect(sceneV3Schema.parse(createSceneV3Fixture()).schemaVersion).toBe(3)
  })

  it('500 节点夹具稳定且不触发能力协商', () => {
    const scene = createLargeSceneFixture(499)
    const parsed = sceneV3Schema.parse(scene)
    expect(parsed.nodes).toHaveLength(500)
    expect(parsed.nodes.filter((node) => node.type === 'mesh')).toHaveLength(499)
    expect(requiredCapabilities(scene)).toEqual([])
  })

  it('M2 布尔/材质槽夹具合法，并声明对应能力', () => {
    const booleanScene = createBooleanSceneFixture()
    const slotsScene = createMaterialSlotsSceneFixture()
    expect(sceneV3Schema.parse(booleanScene).schemaVersion).toBe(3)
    expect(sceneV3Schema.parse(slotsScene).schemaVersion).toBe(3)
    expect(requiredCapabilities(booleanScene)).toEqual(['modifiers'])
    expect(requiredCapabilities(slotsScene)).toEqual(['uvProjection', 'materialSlots'])
  })

  it('无 UV 模型夹具可被导入，且确实没有 uv 属性', async () => {
    const template = await parseModelFile(fixtureBytes('no-uv.glb'), 'glb')
    expect(template.meshes).toHaveLength(1)
    expect(template.meshes[0]?.geometry.getAttribute('uv')).toBeUndefined()
  })

  it('多 mesh 夹具可被导入并保留两个网格', async () => {
    const template = await parseModelFile(fixtureBytes('imported-mesh.glb'), 'glb')
    expect(template.meshes).toHaveLength(2)
    expect(template.triangleCount).toBeGreaterThan(0)
  })

  it('两个 GLB 夹具通过 gltf-validator，且可重复解析', async () => {
    for (const fileName of ['no-uv.glb', 'imported-mesh.glb']) {
      const bytes = fixtureBytes(fileName)
      const first = await validateBytes(bytes, { maxIssues: 100, ignoredIssues: [] })
      const second = await validateBytes(bytes, { maxIssues: 100, ignoredIssues: [] })

      expect(first.issues.numErrors, `${fileName}: ${JSON.stringify(first.issues.messages)}`).toBe(
        0,
      )
      expect(second.issues.numErrors).toBe(0)

      const firstParse = await parseModelFile(bytes, 'glb')
      const secondParse = await parseModelFile(bytes, 'glb')
      expect(secondParse.triangleCount).toBe(firstParse.triangleCount)
      expect(secondParse.meshes).toHaveLength(firstParse.meshes.length)
    }
  })
})
