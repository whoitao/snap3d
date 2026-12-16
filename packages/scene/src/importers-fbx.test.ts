import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { ModelImportError, parseFbxFile } from './index'

function fixture(fileName: string): Uint8Array {
  return new Uint8Array(readFileSync(new URL(`./__fixtures__/${fileName}`, import.meta.url)))
}

describe('M5-5 · FBX 导入', () => {
  it('解析 ASCII FBX 立方体：1 个网格、12 个三角面', async () => {
    const template = await parseFbxFile(fixture('fbx-cube.fbx'))
    expect(template.format).toBe('fbx')
    expect(template.meshes).toHaveLength(1)
    expect(template.triangleCount).toBe(12)
    expect(template.vertexCount).toBeGreaterThan(0)
    expect(template.animationCount).toBe(0)
    expect(template.skinnedMeshCount).toBe(0)
    // 无材质时不应误报材质近似。
    expect(template.warnings).not.toContain('fbx_animation_ignored')
    const geometry = template.meshes[0]!.geometry
    // FBXLoader 输出非索引几何：6 面 × 2 三角 × 3 顶点。
    expect(geometry.getAttribute('position')?.count).toBe(36)
  })

  it('拒绝空文件与非 FBX 内容', async () => {
    await expect(parseFbxFile(new Uint8Array())).rejects.toMatchObject({ code: 'damaged' })
    const notFbx = new TextEncoder().encode('hello world, definitely not fbx')
    const error = await parseFbxFile(notFbx).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ModelImportError)
    expect((error as ModelImportError).code).toBe('format')
  })
})
