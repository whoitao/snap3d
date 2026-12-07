import { describe, expect, it } from 'vitest'

import {
  buildPathMotion,
  createDefaultMotion,
  createDefaultPathPoints,
  collectMotionNodeIds,
  motionSchema,
  pathMotionSchema,
  projectOntoPathMotion,
  resolvePathDistance,
  samplePathMotion,
  type PathMotionConfig,
  type SceneNode,
} from './index'

function circlePath(radius = 0.1, segments = 32): PathMotionConfig {
  return pathMotionSchema.parse({
    type: 'path',
    plane: 'xy',
    mode: 'closed',
    curve: 'spline',
    speed: 0.3,
    points: Array.from({ length: segments }, (_, index) => {
      const angle = (index / segments) * Math.PI * 2
      return [Math.cos(angle) * radius, Math.sin(angle) * radius]
    }),
  })
}

function squarePath(closed = true): PathMotionConfig {
  return pathMotionSchema.parse({
    type: 'path',
    plane: 'xy',
    mode: closed ? 'closed' : 'open',
    curve: 'polyline',
    speed: 1,
    points: [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  })
}

function normalizeAngle(angle: number): number {
  const tau = Math.PI * 2
  return ((angle % tau) + tau) % tau
}

describe('V2.2 · path schema', () => {
  it('默认值：XY 平面、闭合、样条、0.3 m/s、贴切线、按位置相位', () => {
    const parsed = pathMotionSchema.parse({
      type: 'path',
      points: [
        [0, 0],
        [1, 0],
      ],
    })
    expect(parsed).toMatchObject({
      type: 'path',
      plane: 'xy',
      mode: 'closed',
      curve: 'spline',
      speed: 0.3,
      loop: 'pingpong',
      orientation: 'tangent',
      offsetMode: 'fromPosition',
      phaseDeg: 0,
    })
  })

  it('默认动效为半径 0.15 的八点圆环', () => {
    const motion = createDefaultMotion('path')
    expect(motion).toMatchObject({ type: 'path', speed: 0.3, mode: 'closed' })
    if (motion.type !== 'path') return
    expect(motion.points).toHaveLength(8)
    for (const [u, v] of motion.points) {
      expect(Math.hypot(u, v)).toBeCloseTo(0.15, 3)
    }
    expect(createDefaultPathPoints()).toHaveLength(8)
  })

  it('拒绝非法点集：少于 2 点、超过 256 点、NaN', () => {
    expect(pathMotionSchema.safeParse({ type: 'path', points: [[0, 0]] }).success).toBe(false)
    expect(
      pathMotionSchema.safeParse({
        type: 'path',
        points: Array.from({ length: 257 }, () => [0, 0]),
      }).success,
    ).toBe(false)
    expect(pathMotionSchema.safeParse({ type: 'path', points: [[0, Number.NaN]] }).success).toBe(
      false,
    )
  })

  it('motionSchema 接受 path，并拒绝超出范围的速度', () => {
    expect(
      motionSchema.safeParse({ type: 'path', points: createDefaultPathPoints() }).success,
    ).toBe(true)
    expect(
      motionSchema.safeParse({ type: 'path', points: createDefaultPathPoints(), speed: 6 }).success,
    ).toBe(false)
  })

  it('collectMotionNodeIds 把 path 视作动效根节点并收集后代网格', () => {
    const nodes = [
      {
        id: 'n_chain0000',
        type: 'group',
        name: 'chain',
        parentId: null,
        transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        visible: true,
        locked: false,
        motion: { type: 'path', points: createDefaultPathPoints() },
      },
      {
        id: 'n_link0000',
        type: 'mesh',
        name: 'link',
        parentId: 'n_chain0000',
        transform: { position: [0, 0, 0], rotation: [0, 0, 0, 1], scale: [1, 1, 1] },
        visible: true,
        locked: false,
        geometry: { kind: 'primitive', shape: 'box', params: { width: 1, height: 1, depth: 1 } },
        materialId: null,
        castShadow: true,
        receiveShadow: true,
      },
    ] as unknown as SceneNode[]

    const collected = collectMotionNodeIds(nodes)
    expect([...collected.rootIds]).toEqual(['n_chain0000'])
    expect([...collected.meshIds]).toEqual(['n_link0000'])
  })
})

describe('V2.2 · path sampling', () => {
  it('闭合圆环总长接近 2πr', () => {
    const model = buildPathMotion(circlePath(0.1))
    expect(model.totalLength).toBeCloseTo(0.1 * Math.PI * 2, 2)
  })

  it('闭合路径首尾连续', () => {
    const model = buildPathMotion(circlePath(0.1))
    const start = samplePathMotion(model, 0)
    const end = samplePathMotion(model, model.totalLength)
    expect(end.u).toBeCloseTo(start.u, 5)
    expect(end.v).toBeCloseTo(start.v, 5)
    expect(normalizeAngle(end.angle)).toBeCloseTo(normalizeAngle(start.angle), 4)
  })

  it('弧长采样均匀推进：四分之一弧长落在圆的正上方，切线朝左（π）', () => {
    const model = buildPathMotion(circlePath(0.1))
    const quarter = samplePathMotion(model, model.totalLength / 4)
    expect(quarter.u).toBeCloseTo(0, 2)
    expect(quarter.v).toBeCloseTo(0.1, 2)
    // 逆时针从 (0.1, 0) 出发，到正上方时运动方向为 -x。
    expect(normalizeAngle(quarter.angle)).toBeCloseTo(Math.PI, 2)
  })

  it('投影把圆上的点映射回对应弧长', () => {
    const model = buildPathMotion(circlePath(0.1))
    const quarter = projectOntoPathMotion(model, 0, 0.1)
    expect(quarter.distance).toBeCloseTo(model.totalLength / 4, 2)

    const left = projectOntoPathMotion(model, -0.1, 0)
    expect(left.distance).toBeCloseTo(model.totalLength / 2, 2)
  })

  it('折线路径长度与切线角正确', () => {
    const model = buildPathMotion(squarePath(true))
    expect(model.totalLength).toBeCloseTo(4, 6)

    const bottom = samplePathMotion(model, 0.5)
    expect(bottom.u).toBeCloseTo(0.5, 6)
    expect(bottom.v).toBeCloseTo(0, 6)
    expect(Math.abs(bottom.angle)).toBeCloseTo(0, 6)

    const right = samplePathMotion(model, 1.5)
    expect(right.u).toBeCloseTo(1, 6)
    expect(right.v).toBeCloseTo(0.5, 6)
    expect(normalizeAngle(right.angle)).toBeCloseTo(Math.PI / 2, 6)
  })

  it('开放折线路径不闭合，总长为三段', () => {
    const model = buildPathMotion(squarePath(false))
    expect(model.totalLength).toBeCloseTo(3, 6)
  })
})

describe('V2.2 · path distance rules', () => {
  it('闭合路径对总长取模，负速度反向', () => {
    const model = buildPathMotion(circlePath(0.1))
    const total = model.totalLength
    expect(resolvePathDistance(model, 0, 0.1, 1)).toBeCloseTo(0.1, 6)
    expect(resolvePathDistance(model, 0, -0.1, 0.1)).toBeCloseTo(total - 0.01, 6)
    expect(resolvePathDistance(model, 0, 0.1, total / 0.1)).toBeCloseTo(0, 6)
  })

  it('相位按整环比例偏移起始位置', () => {
    const model = buildPathMotion(circlePath(0.1))
    expect(resolvePathDistance(model, 0, 0, 0, 90)).toBeCloseTo(model.totalLength / 4, 6)
  })

  it('开放 clamp 停在一端，pingpong 反射', () => {
    const open = squarePath(false)
    const clampModel = buildPathMotion({ ...open, loop: 'clamp' })
    const total = clampModel.totalLength

    expect(resolvePathDistance(clampModel, 0, 1, 100)).toBeCloseTo(total, 6)
    expect(resolvePathDistance(clampModel, 0, -1, 100)).toBeCloseTo(0, 6)

    const pingpong = buildPathMotion({ ...open, loop: 'pingpong' })
    expect(resolvePathDistance(pingpong, 0, 1, total + 0.5)).toBeCloseTo(total - 0.5, 6)
    expect(resolvePathDistance(pingpong, 0, 1, total * 2 + 0.25)).toBeCloseTo(0.25, 6)
  })
})
