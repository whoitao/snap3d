import { validateBytes } from 'gltf-validator'
import { describe, expect, it } from 'vitest'

import { computeSceneBudget } from './budget'
import { sampleSceneAnimation } from './animation'
import { parseSceneV3 } from './migrate-v3'
import type { Scene } from './schema'
import { createTemplateScene } from './templates'
import {
  createEducationTemplateScene,
  EDUCATION_TEMPLATE_KINDS,
  type EducationTemplateKind,
} from './templates-education'
import { exportSceneToGlb } from './three'
import { composeSceneV3, DEFAULT_SCENE_V3_PRESENTATION } from './v3-presentation'

/** 教育教学类型 config.sceneLimits：maxNodes 400 / 三角面 200k / 投影灯 6。 */
const EDUCATION_LIMITS = { maxNodes: 400, maxTriangles: 200_000, maxShadowLights: 6 }

const meshes = (scene: Scene) => scene.nodes.filter((node) => node.type === 'mesh')

function compose(kind: EducationTemplateKind) {
  const scene = createEducationTemplateScene(kind, { now: new Date(1_700_000_000_000) })
  const composed = composeSceneV3(scene, DEFAULT_SCENE_V3_PRESENTATION, EDUCATION_LIMITS)
  return { scene, composed }
}

describe('教育教学模板', () => {
  it.each(EDUCATION_TEMPLATE_KINDS)('%s 可 compose v3 并通过 parseSceneV3', (kind) => {
    const { scene, composed } = compose(kind)
    expect(scene.projectType).toBe('education')
    expect(composed.success).toBe(true)
    if (!composed.success) return

    expect(composed.data.schemaVersion).toBe(3)
    expect(composed.data.nodes.length).toBe(scene.nodes.length)

    const parsed = parseSceneV3(composed.data, EDUCATION_LIMITS)
    expect(parsed.success).toBe(true)
  })

  it.each(EDUCATION_TEMPLATE_KINDS)('%s 在 200k 三角面预算内', (kind) => {
    const { scene } = compose(kind)
    const budget = computeSceneBudget(scene, { limits: { maxTriangles: 200_000 } })
    expect(budget.ok).toBe(true)
  })

  it.each(EDUCATION_TEMPLATE_KINDS)('%s 节点数不超过 400', (kind) => {
    const { scene } = compose(kind)
    expect(scene.nodes.length).toBeLessThanOrEqual(400)
  })

  it('原子模板含原子核、三层电子层与公转动画', () => {
    const { scene } = compose('atom')
    expect(meshes(scene).filter((node) => node.name.startsWith('质子')).length).toBe(6)
    expect(meshes(scene).filter((node) => node.name.startsWith('中子')).length).toBe(6)
    expect(meshes(scene).filter((node) => node.name.startsWith('电子 ')).length).toBe(6)
    expect(meshes(scene).filter((node) => node.name.endsWith('电子层')).length).toBe(3)
    expect(scene.animation?.tracks.map((track) => track.nodeId)).toContain('n_atompivot01')
  })

  it('阿氏圆模板含两个定点、轨迹圆与 2:1 辅助线', () => {
    const { scene } = compose('apollonius')
    expect(meshes(scene).some((node) => node.name === '阿氏圆轨迹')).toBe(true)
    expect(meshes(scene).filter((node) => node.name.startsWith('定点')).length).toBe(2)
    expect(meshes(scene).filter((node) => node.name.includes('到 A')).length).toBe(2)
    expect(meshes(scene).filter((node) => node.name.includes('到 B')).length).toBe(2)
  })

  it('电路模板含电池、灯泡、开关与导线', () => {
    const { scene } = compose('circuit')
    const names = meshes(scene).map((node) => node.name)
    expect(names).toContain('电池')
    expect(names).toContain('灯泡玻璃')
    expect(names).toContain('开关闸刀')
    expect(names.filter((name) => name === '导线').length).toBe(5)
    expect(scene.animation?.tracks.map((track) => track.nodeId)).toContain('n_circuitbulbglass')
  })

  it('地球模板含球体、地轴、赤道与 12 秒自转轨道', () => {
    const { scene } = compose('earth')
    const names = meshes(scene).map((node) => node.name)
    expect(names).toContain('地球球体')
    expect(names).toContain('地轴')
    expect(names).toContain('赤道')
    expect(names.filter((name) => name.startsWith('陆地')).length).toBe(6)

    expect(scene.animation?.duration).toBe(12)
    expect(scene.animation?.loop).toBe(true)
    expect(scene.animation?.tracks).toHaveLength(1)
    expect(scene.animation?.tracks[0]?.nodeId).toBe('n_earthglobe1')
    expect(scene.animation?.tracks[0]?.keyframes.length).toBeGreaterThanOrEqual(9)
  })

  it('DNA 模板含双链骨架、四色碱基与整体旋转轨道', () => {
    const { scene } = compose('dna')
    const names = meshes(scene).map((node) => node.name)
    expect(names.filter((name) => name.startsWith('骨架 A')).length).toBe(16)
    expect(names.filter((name) => name.startsWith('骨架 B')).length).toBe(16)
    expect(names.filter((name) => name.startsWith('碱基对')).length).toBe(32)
    expect(scene.animation?.tracks[0]?.nodeId).toBe('n_dnagroup001')
  })

  it.each<EducationTemplateKind>(['earth', 'dna'])(
    '%s 动画采样随时间变化（MP4 导出复用同一采样器）',
    (kind) => {
      const { scene } = compose(kind)
      const animationValue = scene.animation
      expect(animationValue).toBeTruthy()
      if (!animationValue) return

      const nodeId = kind === 'earth' ? 'n_earthglobe1' : 'n_dnagroup001'
      const start = sampleSceneAnimation(animationValue, 0).get(nodeId)?.rotation
      const quarter = sampleSceneAnimation(animationValue, 3).get(nodeId)?.rotation
      expect(start).toBeTruthy()
      expect(quarter).toBeTruthy()
      expect(quarter).not.toEqual(start)
    },
  )

  it('代码兜底：createTemplateScene("education") 返回地球自转起点', () => {
    const scene = createTemplateScene('education')
    expect(scene.projectType).toBe('education')
    expect(meshes(scene).some((node) => node.name === '地球球体')).toBe(true)
    expect(scene.animation?.tracks[0]?.nodeId).toBe('n_earthglobe1')
  })

  it('不同模板共用材质表但节点互不复用', () => {
    const earth = createEducationTemplateScene('earth')
    const dna = createEducationTemplateScene('dna')
    expect(Object.keys(earth.materials).length).toBe(Object.keys(dna.materials).length)
    const earthIds = new Set(earth.nodes.map((node) => node.id))
    expect(dna.nodes.some((node) => earthIds.has(node.id) && node.id !== 'cam_main0000000')).toBe(
      false,
    )
  })
})

describe('教育教学模板 GLB 导出', () => {
  it.each<EducationTemplateKind>(['earth', 'dna'])(
    '%s 导出 GLB 含动画且通过 glTF Validator',
    async (kind) => {
      const { scene } = compose(kind)
      const glb = await exportSceneToGlb(scene)

      expect(new TextDecoder().decode(glb.slice(0, 4))).toBe('glTF')

      const view = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
      const chunkLength = view.getUint32(12, true)
      const json = JSON.parse(new TextDecoder().decode(glb.slice(20, 20 + chunkLength))) as {
        animations?: Array<{ channels?: unknown[] }>
      }
      expect((json.animations ?? []).length).toBeGreaterThan(0)

      const report = await validateBytes(glb, { maxIssues: 100, ignoredIssues: [] })
      expect(report.issues.numErrors).toBe(0)
      expect(report.issues.messages.filter((message) => message.severity === 0)).toEqual([])
    },
  )
})
