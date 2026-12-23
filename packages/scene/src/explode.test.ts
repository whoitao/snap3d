import { describe, expect, it } from 'vitest'

import * as THREE from 'three'

import {
  applyExplodePose,
  buildSceneGroup,
  collectExplodeNodeIds,
  collectExportAnimationClips,
  composeSceneV3,
  createDefaultExplodeConfig,
  createExplodeAnimationClip,
  createExplodePoseRuntime,
  downgradeSceneV3,
  evaluateExplodeOffsets,
  EXPLODE_DEFAULTS,
  explodeOffsetToChildLocal,
  explodeSchema,
  explodeVideoProgress,
  exportSceneFile,
  exportSceneToGlb,
  normalizeSceneForRuntime,
  parseSceneV3,
  readExplodeConfig,
  sceneExportWarnings,
  sceneV3Schema,
  summarizeExplodeExport,
  type ExplodeChildBox,
  type Scene,
  type SceneNode,
} from './index'
import { createSceneV3Fixture } from './__fixtures__/scenes'
import { SCENE_V1_FULL } from './__fixtures__/scene-v1'

function box(
  id: string,
  center: [number, number, number],
  half: [number, number, number] = [0.5, 0.5, 0.5],
): ExplodeChildBox {
  return {
    id,
    min: [center[0] - half[0], center[1] - half[1], center[2] - half[2]],
    max: [center[0] + half[0], center[1] + half[1], center[2] + half[2]],
  }
}

function node(id: string, parentId: string | null, extra: Record<string, unknown> = {}): SceneNode {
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

const meshExtra = {
  type: 'mesh',
  geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
  materialId: null,
  castShadow: true,
  receiveShadow: true,
}

describe('V2.3 · explode schema', () => {
  it('默认值与 createDefaultExplodeConfig 一致', () => {
    expect(explodeSchema.parse({})).toEqual({
      mode: 'radial',
      axis: 'y',
      spread: 0.5,
      stagger: 0,
      autoPlay: false,
      duration: 1.2,
      playback: 'once',
    })
    expect(createDefaultExplodeConfig()).toEqual(EXPLODE_DEFAULTS)
    expect(EXPLODE_DEFAULTS).toMatchObject({ mode: 'radial', axis: 'y', spread: 0.5 })
  })

  it('拒绝非法参数', () => {
    expect(explodeSchema.safeParse({ mode: 'spiral' }).success).toBe(false)
    expect(explodeSchema.safeParse({ axis: 'w' }).success).toBe(false)
    expect(explodeSchema.safeParse({ spread: -0.1 }).success).toBe(false)
    expect(explodeSchema.safeParse({ spread: 2.1 }).success).toBe(false)
    expect(explodeSchema.safeParse({ spread: Number.NaN }).success).toBe(false)
    expect(explodeSchema.safeParse({ stagger: 1.1 }).success).toBe(false)
    expect(explodeSchema.safeParse({ duration: 0.1 }).success).toBe(false)
    expect(explodeSchema.safeParse({ duration: 10.1 }).success).toBe(false)
    expect(explodeSchema.safeParse({ playback: 'reverse' }).success).toBe(false)
    expect(explodeSchema.safeParse({ extra: true }).success).toBe(false)
  })

  it('读取非法节点返回 null', () => {
    expect(readExplodeConfig({ explode: { mode: 'unknown' } })).toBeNull()
    expect(readExplodeConfig({ explode: { duration: 0 } })).toBeNull()
    expect(readExplodeConfig(null)).toBeNull()
  })
})

describe('V2.3 · explode evaluator', () => {
  it('0 / 1 个子件不产生位移', () => {
    const config = createDefaultExplodeConfig()
    expect(evaluateExplodeOffsets(config, [], 1).size).toBe(0)
    const single = evaluateExplodeOffsets(config, [box('a', [3, 0, 0])], 1)
    expect(single.get('a')).toEqual([0, 0, 0])
  })

  it('radial：沿装配中心方向外移，位移量 = spread × 最大边 × 1/6 × 进度', () => {
    const boxes = [box('a', [-3, 0, 0], [1, 0.5, 0.5]), box('b', [3, 0, 0], [1, 0.5, 0.5])]
    const config = explodeSchema.parse({ mode: 'radial', spread: 0.5 })

    const full = evaluateExplodeOffsets(config, boxes, 1)
    // 最大边为 8，spread 0.5 × 基准 1/6 → 位移 2/3。
    expect(full.get('a')![0]).toBeCloseTo(-(2 / 3), 8)
    expect(full.get('a')![1]).toBeCloseTo(0, 8)
    expect(full.get('b')![0]).toBeCloseTo(2 / 3, 8)

    const half = evaluateExplodeOffsets(config, boxes, 0.5)
    expect(half.get('a')![0]).toBeCloseTo(-(1 / 3), 8)
    expect(half.get('b')![0]).toBeCloseTo(1 / 3, 8)

    const zero = evaluateExplodeOffsets(config, boxes, 0)
    expect(zero.get('a')).toEqual([0, 0, 0])
    expect(zero.get('b')).toEqual([0, 0, 0])
  })

  it('axis：按配置轴向两侧分离，仅使用轴向分量', () => {
    const boxes = [box('a', [0, -2, 0]), box('b', [0, 2, 0])]
    const config = explodeSchema.parse({ mode: 'axis', axis: 'y', spread: 0.5 })
    const offsets = evaluateExplodeOffsets(config, boxes, 1)
    // 最大边为 5，spread 0.5 × 基准 1/6 → 位移 5/12。
    expect(offsets.get('a')![1]).toBeCloseTo(-(5 / 12), 8)
    expect(offsets.get('b')![1]).toBeCloseTo(5 / 12, 8)

    const xAxis = evaluateExplodeOffsets({ ...config, axis: 'x' }, boxes, 1)
    // 子件在 X 轴投影为 0，退化分支按场景顺序交替 +X / -X。
    expect(xAxis.get('a')![0]).toBeCloseTo(5 / 12, 8)
    expect(xAxis.get('b')![0]).toBeCloseTo(-(5 / 12), 8)
  })

  it('radial 同心子件按场景顺序沿轴确定性错开，单件取 +axis 半个位移', () => {
    const concentric = [box('a', [0, 0, 0]), box('b', [0, 0, 0])]
    const config = explodeSchema.parse({ mode: 'radial', axis: 'z', spread: 0.5 })
    // 两个边长 1 的同心盒：union 最大边 1，amp = 1/12。
    const offsets = evaluateExplodeOffsets(config, concentric, 1)
    // order 0 → t = -1/3；order 1 → t = 1/3。
    expect(offsets.get('a')![2]).toBeCloseTo((1 / 12) * (-1 / 3), 8)
    expect(offsets.get('b')![2]).toBeCloseTo((1 / 12) * (1 / 3), 8)
    expect(offsets.get('a')![0]).toBe(0)
    expect(offsets.get('b')![0]).toBe(0)

    const mixed = [box('left', [-2, 0, 0]), box('center', [0, 0, 0]), box('right', [2, 0, 0])]
    const mixedOffsets = evaluateExplodeOffsets(
      explodeSchema.parse({ mode: 'radial', axis: 'y', spread: 0.5 }),
      mixed,
      1,
    )
    // union 最大边为 5；两侧按 ±X 外移，中心零向量 t = 0.5 沿 +Y。
    expect(mixedOffsets.get('left')![0]).toBeCloseTo(-(5 / 12), 8)
    expect(mixedOffsets.get('right')![0]).toBeCloseTo(5 / 12, 8)
    expect(mixedOffsets.get('center')![1]).toBeCloseTo((0.5 * 5 * 0.5) / 6, 8)
  })

  it('axis 零投影子件按顺序交替分向', () => {
    const boxes = [box('a', [0, -2, 0]), box('b', [0, 0, 0]), box('c', [0, 2, 0])]
    // union 中心在 0；a/c 投影非零按符号，b 零投影取 +a。
    const config = explodeSchema.parse({ mode: 'axis', axis: 'y', spread: 0.5 })
    const offsets = evaluateExplodeOffsets(config, boxes, 1)
    const amp = (0.5 * 5) / 6
    expect(offsets.get('a')![1]).toBeCloseTo(-amp, 8)
    expect(offsets.get('c')![1]).toBeCloseTo(amp, 8)
    // 只有 b 落在零投影组，order 0 → +axis。
    expect(offsets.get('b')![1]).toBeCloseTo(amp, 8)
  })

  it('stagger：后启动的子件按 rank 延迟完成', () => {
    const boxes = [box('a', [-2, 0, 0]), box('b', [2, 0, 0])]
    const config = explodeSchema.parse({ mode: 'radial', stagger: 1, spread: 0.5 })
    const progressHalf = evaluateExplodeOffsets(config, boxes, 0.5)
    expect(progressHalf.get('a')![0]).toBeCloseTo(-(5 / 12), 8)
    expect(progressHalf.get('b')![0]).toBeCloseTo(0, 8)

    const progressFull = evaluateExplodeOffsets(config, boxes, 1)
    expect(progressFull.get('a')![0]).toBeCloseTo(-(5 / 12), 8)
    expect(progressFull.get('b')![0]).toBeCloseTo(5 / 12, 8)
  })
})

describe('V2.3 · explode collection & migration', () => {
  it('父节点拆解覆盖整棵子树，嵌套子节点只覆盖自己的子树', () => {
    const nodes = [
      node('n_root0000', null, { explode: { mode: 'radial' } }),
      node('n_child0000', 'n_root0000'),
      node('n_mesh0000', 'n_child0000', meshExtra),
      node('n_other0000', null, { ...meshExtra, explode: { mode: 'axis' } }),
    ]
    const collected = collectExplodeNodeIds(nodes)
    expect([...collected.rootIds].sort()).toEqual(['n_other0000', 'n_root0000'])
    expect([...collected.meshIds].sort()).toEqual(['n_mesh0000', 'n_other0000'])
  })

  it('v3 → v2 丢弃 explode 并给出警告', () => {
    const scene = structuredClone(SCENE_V1_FULL) as Record<string, unknown>
    const nodes = scene.nodes as Array<Record<string, unknown>>
    const mesh = nodes.find((item) => item.type === 'mesh')
    if (!mesh) throw new Error('fixture 缺少 mesh')
    mesh.explode = {
      mode: 'radial',
      axis: 'y',
      spread: 0.5,
      stagger: 0,
      autoPlay: false,
      duration: 1.2,
      playback: 'once',
    }

    const parsed = parseSceneV3(scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const downgraded = downgradeSceneV3(parsed.data)
    expect(downgraded.ok).toBe(true)
    if (!downgraded.ok) return
    expect(downgraded.warnings).toContainEqual(
      expect.objectContaining({ code: 'V3_FIELDS_DROPPED', path: 'nodes[].explode' }),
    )
    for (const item of downgraded.scene.nodes as Array<Record<string, unknown>>) {
      expect(item.explode).toBeUndefined()
    }
  })

  it('v3 读取把 explode 留在编辑底稿，保存后原样写回', () => {
    const scene = structuredClone(SCENE_V1_FULL) as Record<string, unknown>
    const nodes = scene.nodes as Array<Record<string, unknown>>
    const mesh = nodes.find((item) => item.type === 'mesh')
    if (!mesh) throw new Error('fixture 缺少 mesh')
    const explode = {
      mode: 'axis',
      axis: 'z',
      spread: 1,
      stagger: 0.2,
      autoPlay: true,
      duration: 2,
      playback: 'pingpong',
    }
    mesh.explode = explode

    const parsed = parseSceneV3(scene)
    expect(parsed.success).toBe(true)
    if (!parsed.success) return

    const runtime = normalizeSceneForRuntime(parsed.data)
    const baseNode = runtime.scene.nodes.find((item) => item.id === mesh.id)
    expect(readExplodeConfig(baseNode)).toEqual(explode)

    const composed = composeSceneV3(runtime.scene, runtime.presentation)
    expect(composed.success).toBe(true)
    if (!composed.success) return
    const savedNode = composed.data.nodes.find((item) => item.id === mesh.id)
    expect(readExplodeConfig(savedNode)).toEqual(explode)
  })
})

function explodeExportScene(
  options: {
    childCount?: number
    stagger?: number
    duration?: number
  } = {},
): Scene {
  const raw = structuredClone(createSceneV3Fixture())
  const nodes = raw.nodes as Record<string, unknown>[]
  const materialId = Object.keys(raw.materials as Record<string, unknown>)[0]!
  const count = options.childCount ?? 2
  nodes.push({
    id: 'n_expgrp00001',
    type: 'group',
    name: '拆解组',
    parentId: null,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
    visible: true,
    locked: false,
    explode: {
      mode: 'radial',
      axis: 'y',
      spread: 0.5,
      stagger: options.stagger ?? 0,
      autoPlay: false,
      duration: options.duration ?? 1.2,
      playback: 'once',
    },
  })
  for (let index = 0; index < count; index += 1) {
    const x = count === 2 ? (index === 0 ? -2 : 2) : (index % 25) * 1.2
    const z = count === 2 ? 0 : Math.floor(index / 25) * 1.2
    nodes.push({
      id: `n_expbox0${String(index).padStart(5, '0')}`,
      type: 'mesh',
      name: `拆解盒子${index}`,
      parentId: 'n_expgrp00001',
      transform: { position: [x, 0, z], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
      visible: true,
      locked: false,
      geometry: {
        kind: 'primitive',
        shape: 'box',
        params: { width: 1, height: 1, depth: 1 },
      },
      materialId,
      castShadow: true,
      receiveShadow: true,
    })
  }
  return sceneV3Schema.parse(raw) as unknown as Scene
}

function readGlbJson(data: Uint8Array): Record<string, unknown> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const length = view.getUint32(12, true)
  return JSON.parse(new TextDecoder().decode(data.subarray(20, 20 + length))) as Record<
    string,
    unknown
  >
}

describe('M3 · explode export', () => {
  it('子件局部换算：考虑旋转与缩放', () => {
    const node = {
      transform: {
        position: [0, 0, 0],
        rotation: [0, 0, 0, 1],
        scale: [2, 4, 1],
      },
    } as unknown as SceneNode
    expect(explodeOffsetToChildLocal(node, [2, 8, 3])).toEqual([1, 2, 3])

    // 绕 Z 轴 +90°：父空间 +X 在子件局部为 -Y。
    const rotated = {
      transform: {
        position: [0, 0, 0],
        rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
        scale: [1, 1, 1],
      },
    } as unknown as SceneNode
    const local = explodeOffsetToChildLocal(rotated, [2, 0, 0])
    expect(local[0]).toBeCloseTo(0, 8)
    expect(local[1]).toBeCloseTo(-2, 8)
    expect(local[2]).toBeCloseTo(0, 8)
  })

  it('GLB 默认导出拆解动画 clip：基础位置 → 拆解位置', async () => {
    const scene = explodeExportScene()
    const built = await buildSceneGroup(scene)
    const bundle = collectExportAnimationClips(scene, built, { explodeMode: 'animation' })
    expect(bundle.explodeTrackCount).toBe(2)
    expect(bundle.explodeExceeded).toBe(false)
    const clip = bundle.clips.find((item) => item.name === 'Snap3D Explode')
    expect(clip).toBeTruthy()
    expect(clip!.tracks).toHaveLength(2)
    expect(clip!.duration).toBeCloseTo(1.2, 6)

    const childA = built.objects.get('n_expbox000000')!
    const trackA = clip!.tracks.find(
      (item) => item.name === `${childA.uuid}.position`,
    ) as THREE.VectorKeyframeTrack
    expect(trackA).toBeTruthy()
    expect(Array.from(trackA.times)[0]).toBe(0)
    expect(Array.from(trackA.times)[1]).toBeCloseTo(1.2, 5)
    expect(Array.from(trackA.values).slice(0, 3)).toEqual([-2, 0, 0])
    expect(Array.from(trackA.values).slice(3, 6)[0]).toBeCloseTo(-2 - 5 / 12, 6)
    expect(Array.from(trackA.values).slice(4, 6)).toEqual([0, 0])
    built.dispose()

    const glb = await exportSceneToGlb(scene)
    const json = readGlbJson(glb)
    const animations = json.animations as Array<{ name?: string }>
    expect(animations?.some((item) => item.name === 'Snap3D Explode')).toBe(true)
  })

  it('错峰拆解动画按子件启动/结束时间生成关键帧', async () => {
    const scene = explodeExportScene({ stagger: 1, duration: 2 })
    const built = await buildSceneGroup(scene)
    const result = createExplodeAnimationClip(scene, built.objects)
    const clip = result.clip!
    const childA = built.objects.get('n_expbox000000')!
    const trackA = clip.tracks.find(
      (item) => item.name === `${childA.uuid}.position`,
    ) as THREE.VectorKeyframeTrack
    // rank 0：0 → 1s 到达拆解位置，剩余时间保持。
    expect(Array.from(trackA.times)).toEqual([0, 1, 2])
    const childB = built.objects.get('n_expbox000001')!
    const trackB = clip.tracks.find(
      (item) => item.name === `${childB.uuid}.position`,
    ) as THREE.VectorKeyframeTrack
    // rank 1：1s 才启动，2s 到达。
    expect(Array.from(trackB.times)).toEqual([0, 1, 2])
    expect(Array.from(trackB.values).slice(3, 6)).toEqual([2, 0, 0])
    expect(Array.from(trackB.values).slice(6, 9)[0]).toBeCloseTo(2 + 5 / 12, 6)
    built.dispose()
  })

  it('静态拆解态导出写入偏移，装配态保持基础位置', async () => {
    const scene = explodeExportScene()
    const built = await buildSceneGroup(scene)
    const child = built.objects.get('n_expbox000000')!
    expect(child.position.toArray()).toEqual([-2, 0, 0])
    applyExplodePose(scene, built.objects, 1)
    expect(child.position.x).toBeCloseTo(-2 - 5 / 12, 6)
    built.dispose()

    const exploded = await exportSceneFile(scene, { format: 'glb', explodeMode: 'exploded' })
    const explodedJson = readGlbJson(exploded.data)
    expect(explodedJson.animations).toBeUndefined()
    const explodedNodes = explodedJson.nodes as Array<{
      name?: string
      translation?: number[]
      matrix?: number[]
    }>
    const explodedChild = explodedNodes.find((node) => node.name === '拆解盒子0')
    expect(explodedChild?.translation?.[0] ?? explodedChild?.matrix?.[12]).toBeCloseTo(
      -2 - 5 / 12,
      5,
    )

    const assembled = await exportSceneToGlb(scene, { explodeMode: 'assembly' })
    const assembledJson = readGlbJson(assembled)
    expect(assembledJson.animations).toBeUndefined()
    const assembledNodes = assembledJson.nodes as Array<{
      name?: string
      translation?: number[]
      matrix?: number[]
    }>
    const assembledChild = assembledNodes.find((node) => node.name === '拆解盒子0')
    expect(assembledChild?.translation?.[0] ?? assembledChild?.matrix?.[12]).toBeCloseTo(-2, 5)
  })

  it('视频运行时按时间叠加拆解偏移，reset 后回到基础位置', async () => {
    const scene = explodeExportScene()
    const built = await buildSceneGroup(scene)
    const child = built.objects.get('n_expbox000000')!
    const runtime = createExplodePoseRuntime(scene, built.objects)
    expect(runtime.active).toBe(true)
    runtime.reset()
    runtime.apply((config) => explodeVideoProgress(config, 0.6))
    expect(child.position.x).toBeCloseTo(-2 - 5 / 24, 6)
    runtime.reset()
    expect(child.position.toArray()).toEqual([-2, 0, 0])
    built.dispose()
  })

  it('超出 ANIMATION_LIMITS 时回退静态姿态并提示', async () => {
    const scene = explodeExportScene({ childCount: 201 })
    const summary = summarizeExplodeExport(scene)
    expect(summary.tracks).toBe(201)
    expect(sceneExportWarnings(scene, 'glb')).toContain('explode_animation_limits_exceeded')

    const built = await buildSceneGroup(scene)
    const result = createExplodeAnimationClip(scene, built.objects)
    expect(result.exceeded).toBe(true)
    expect(result.clip).toBeNull()
    built.dispose()

    const exported = await exportSceneFile(scene, { format: 'glb' })
    expect(exported.warnings).toContain('explode_animation_limits_exceeded')
    const json = readGlbJson(exported.data)
    expect(json.animations).toBeUndefined()
  })

  it('非 GLB/glTF 选择拆解动画时提示不支持；关闭关键帧动画不影响拆解动画', async () => {
    const scene = explodeExportScene()
    expect(sceneExportWarnings(scene, 'obj', { explodeMode: 'animation' })).toContain(
      'explode_animation_not_supported',
    )
    const exported = await exportSceneFile(scene, { format: 'obj', explodeMode: 'animation' })
    expect(exported.warnings).toContain('explode_animation_not_supported')

    const built = await buildSceneGroup(scene)
    const bundle = collectExportAnimationClips(scene, built, {
      includeAnimation: false,
      explodeMode: 'animation',
    })
    expect(bundle.clips.map((clip) => clip.name)).toEqual(['Snap3D Explode'])
    built.dispose()
  })
})
