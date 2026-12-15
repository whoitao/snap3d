/**
 * M0-6：生成模型导入测试夹具。
 *
 * 产物：
 * - src/__fixtures__/no-uv.glb：单个无法线/UV 的盒子；
 * - src/__fixtures__/imported-mesh.glb：两个 mesh（无 UV/法线）的组装件。
 *
 * 运行：node packages/scene/scripts/generate-fixtures.mjs
 * 该脚本只用于生成夹具，不参与运行时；执行后提交 .glb 二进制即可。
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'

// Node 没有 FileReader；GLTFExporter 的二进制分支会用到。
if (typeof globalThis.FileReader === 'undefined') {
  globalThis.FileReader = class FileReader {
    result = null
    onloadend = null
    onload = null
    onerror = null

    readAsArrayBuffer(blob) {
      blob
        .arrayBuffer()
        .then((buffer) => {
          this.result = buffer
          this.onload?.()
          this.onloadend?.()
        })
        .catch((error) => {
          this.onerror?.(error)
          this.onloadend?.()
        })
    }

    readAsDataURL(blob) {
      blob
        .arrayBuffer()
        .then((buffer) => {
          this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`
          this.onload?.()
          this.onloadend?.()
        })
        .catch((error) => {
          this.onerror?.(error)
          this.onloadend?.()
        })
    }
  }
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const outputDir = join(root, 'src', '__fixtures__')

function noUvGeometry(geometry) {
  geometry.deleteAttribute('uv')
  geometry.deleteAttribute('normal')
  return geometry
}

async function exportGlb(scene, fileName) {
  const exporter = new GLTFExporter()
  const result = await exporter.parseAsync(scene, { binary: true })
  if (!(result instanceof ArrayBuffer)) throw new Error('GLTFExporter 未返回 ArrayBuffer')
  writeFileSync(join(outputDir, fileName), Buffer.from(result))
  console.log(`wrote ${fileName} (${result.byteLength} bytes)`)
}

const material = new MeshStandardMaterial({ color: '#8c8f96', roughness: 0.7, metalness: 0.1 })

const single = new Scene()
single.add(new Mesh(noUvGeometry(new BoxGeometry(0.6, 0.4, 0.3)), material))

const assembly = new Group()
const box = new Mesh(noUvGeometry(new BoxGeometry(0.8, 0.3, 0.5)), material)
box.position.set(-0.2, 0.15, 0)
const cylinder = new Mesh(noUvGeometry(new CylinderGeometry(0.16, 0.16, 0.9, 24)), material)
cylinder.position.set(0.45, 0.45, 0)
assembly.add(box, cylinder)

const multi = new Scene()
multi.add(assembly)

await exportGlb(single, 'no-uv.glb')
await exportGlb(multi, 'imported-mesh.glb')
