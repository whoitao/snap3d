import { describe, expect, it } from 'vitest'

import {
  changeMotionType,
  collectMotionNodeIds,
  composeSceneV3,
  createDefaultMotion,
  downgradeSceneV3,
  evaluateMotion,
  motionSchema,
  normalizeSceneForRuntime,
  parseSceneV3,
  readMotionConfig,
  type SceneNode,
} from './index'
import { SCENE_V1_FULL } from './__fixtures__/scene-v1'

function motionNode(
  id: string,
  parentId: string | null,
  extra: Record<string, unknown> = {},
): SceneNode {
  return {
    id,
    type: 'group',
    name: id,
    parentId,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    locked: false,
    ...extra,
  } as unknown as SceneNode
}

describe('V2.2 · motion schema', () => {
  it('默认值：spin 30 RPM、Y 轴、原点', () => {
    const motion = motionSchema.parse({ type: 'spin' })
    expect(motion).toEqual({
      type: 'spin',
      axis: 'y',
      rpm: 30,
      phaseDeg: 0,
      pivot: 'origin',
    })
  })

  it('四类动效默认值', () => {
    expect(createDefaultMotion('oscillate')).toMatchObject({
      type: 'oscillate',
      axis: 'x',
      amplitude: 0.1,
      frequency: 0.5,
    })
    expect(createDefaultMotion('float')).toMatchObject({
      type: 'float',
      amplitude: 0.05,
      frequency: 0.5,
    })
    expect(createDefaultMotion('pulse')).toMatchObject({
      type: 'pulse',
      amplitude: 0.05,
      frequency: 0.8,
    })
  })

  it('拒绝 NaN、Infinity 和超范围参数', () => {
    expect(motionSchema.safeParse({ type: 'spin', rpm: Number.NaN }).success).toBe(false)
    expect(motionSchema.safeParse({ type: 'spin', rpm: Number.POSITIVE_INFINITY }).success).toBe(
      false,
    )
    expect(motionSchema.safeParse({ type: 'oscillate', amplitude: 11 }).success).toBe(false)
    expect(motionSchema.safeParse({ type: 'pulse', amplitude: 1.1 }).success).toBe(false)
  })

  it('读取非法节点返回 null', () => {
    expect(readMotionConfig({ motion: { type: 'unknown' } })).toBeNull()
    expect(readMotionConfig(null)).toBeNull()
  })

  it('切换类型保留轴、相位与同义参数', () => {
    const spin = motionSchema.parse({
      type: 'spin',
      axis: 'z',
      rpm: 120,
      phaseDeg: 30,
      pivot: 'center',
    })
    const next = changeMotionType(spin, 'oscillate')
    expect(next).toMatchObject({ type: 'oscillate', axis: 'z', phaseDeg: 30 })

    const back = changeMotionType(next, 'spin')
    expect(back).toMatchObject({ type: 'spin', axis: 'z', phaseDeg: 30 })
  })
})

describe('V2.2 · motion evaluator', () => {
  it('30 RPM、相位 0：0.5 秒 90°、1 秒 180°', () => {
    const motion = motionSchema.parse({ type: 'spin', rpm: 30, pivot: 'origin' })
    expect(evaluateMotion(motion, 0).rotation[1]).toBeCloseTo(0, 8)
    expect(evaluateMotion(motion, 0.5).rotation[1]).toBeCloseTo(Math.PI / 2, 8)
    expect(evaluateMotion(motion, 1).rotation[1]).toBeCloseTo(Math.PI, 8)
  })

  it('负 RPM 反向', () => {
    const motion = motionSchema.parse({ type: 'spin', rpm: -30 })
    expect(evaluateMotion(motion, 1).rotation[1]).toBeCloseTo(-Math.PI, 8)
  })

  it('相位 90° 时 0 秒从 90° 开始', () => {
    const motion = motionSchema.parse({ type: 'spin', phaseDeg: 90 })
    expect(evaluateMotion(motion, 0).rotation[1]).toBeCloseTo(Math.PI / 2, 8)
  })

  it('pivot=center 时绕局部中心旋转', () => {
    const motion = motionSchema.parse({ type: 'spin', rpm: 30, pivot: 'center' })
    const sample = evaluateMotion(motion, 1, [1, 0, 0])
    // 绕 Y 轴转 180°，中心 [1,0,0] 到 [-1,0,0]，位移 = 2。
    expect(sample.position[0]).toBeCloseTo(2, 8)
    expect(sample.position[1]).toBeCloseTo(0, 8)
    expect(sample.position[2]).toBeCloseTo(0, 8)
  })

  it('oscillate / float 在 1/4 周期到达振幅', () => {
    const oscillate = motionSchema.parse({ type: 'oscillate', frequency: 1, amplitude: 0.2 })
    expect(evaluateMotion(oscillate, 0.25).position[0]).toBeCloseTo(0.2, 8)
    const float = motionSchema.parse({ type: 'float', frequency: 0.5, amplitude: 0.1 })
    expect(evaluateMotion(float, 0.5).position[1]).toBeCloseTo(0.1, 8)
  })

  it('pulse 在 1/4 周期放大', () => {
    const pulse = motionSchema.parse({ type: 'pulse', frequency: 1, amplitude: 0.1 })
    expect(evaluateMotion(pulse, 0.25).scale[0]).toBeCloseTo(1.1, 8)
  })
})

describe('V2.2 · motion collection & migration', () => {
  it('父节点动效覆盖整棵子树，子节点只覆盖自己的子树', () => {
    const nodes = [
      motionNode('n_root0000', null, { motion: { type: 'float' } }),
      motionNode('n_child0000', 'n_root0000'),
      motionNode('n_mesh0000', 'n_child0000', {
        type: 'mesh',
        geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
        materialId: null,
        castShadow: true,
        receiveShadow: true,
      }),
      motionNode('n_other0000', null, {
        type: 'mesh',
        geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
        materialId: null,
        castShadow: true,
        receiveShadow: true,
        motion: { type: 'spin' },
      }),
    ]

    const collected = collectMotionNodeIds(nodes)
    expect([...collected.rootIds].sort()).toEqual(['n_other0000', 'n_root0000'])
    expect([...collected.meshIds]).toEqual(['n_mesh0000', 'n_other0000'])
  })

  it('v3 → v2 丢弃 motion 并给出警告', () => {
    const scene = structuredClone(SCENE_V1_FULL) as Record<string, unknown>
    const nodes = scene.nodes as Array<Record<string, unknown>>
    const mesh = nodes.find((node) => node.type === 'mesh')
    if (!mesh) throw new Error('fixture 缺少 mesh')
    mesh.motion = { type: 'spin', axis: 'y', rpm: 30, phaseDeg: 0, pivot: 'origin' }

    const parsed = parseSceneV3(scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const downgraded = downgradeSceneV3(parsed.data)
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return
    expect(downgraded.warnings).toContainEqual(
      expect.objectContaining({ code: 'V3_FIELDS_DROPPED', path: 'nodes[].motion' }),
    )
    for (const node of downgraded.scene.nodes as Array<Record<string, unknown>>) {
      expect(node.motion).toBeUndefined()
    }
  })

  it('v3 读取把 motion 留在编辑底稿，保存后原样写回', () => {
    const scene = structuredClone(SCENE_V1_FULL) as Record<string, unknown>
    const nodes = scene.nodes as Array<Record<string, unknown>>
    const mesh = nodes.find((node) => node.type === 'mesh')
    if (!mesh) throw new Error('fixture 缺少 mesh')
    const motion = { type: 'spin', axis: 'y', rpm: 60, phaseDeg: 4.5, pivot: 'origin' }
    mesh.motion = motion

    const parsed = parseSceneV3(scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const runtime = normalizeSceneForRuntime(parsed.data)
    const baseNode = runtime.scene.nodes.find((node) => node.id === mesh.id)
    expect(readMotionConfig(baseNode)).toEqual(motion)

    const composed = composeSceneV3(runtime.scene, runtime.presentation)
    expect(composed.success).toBe(true)
    if (!composed.success) return
    const savedNode = composed.data.nodes.find((node) => node.id === mesh.id)
    expect(readMotionConfig(savedNode)).toEqual(motion)
  })
})
