import { describe, expect, it } from 'vitest'

import { fitPathPoints, MAX_FIT_POINTS, orderClosedNearest } from './motion-path-tools'

describe('motion-path-tools · closed ordering', () => {
  it('把打乱的方形顶点排成首尾相邻的环', () => {
    const points: [number, number][] = [
      [1, 1],
      [0, 0],
      [1, 0],
      [0, 1],
    ]
    const ordered = orderClosedNearest(points)
    expect(ordered).toHaveLength(4)
    expect(ordered[0]).toEqual([0, 0])
    // 起点确定后，每一步都应跳到最近的未访问顶点（边长 1）。
    for (let i = 1; i < ordered.length; i += 1) {
      const previous = ordered[i - 1]
      const current = ordered[i]
      expect(Math.hypot(current[0] - previous[0], current[1] - previous[1])).toBeCloseTo(1, 6)
    }
  })

  it('两点时原样返回', () => {
    expect(
      orderClosedNearest([
        [2, 3],
        [0, 0],
      ]),
    ).toEqual([
      [2, 3],
      [0, 0],
    ])
  })
})

describe('motion-path-tools · fitPathPoints', () => {
  it('闭合模式按最近邻排序，开放模式沿用输入顺序', () => {
    const positions: [number, number, number][] = [
      [1, 1, 0],
      [0, 0, 0],
      [1, 0, 0],
      [0, 1, 0],
    ]
    const closed = fitPathPoints(positions, 'xy', 'closed')
    expect(closed[0]).toEqual([0, 0])
    const open = fitPathPoints(positions, 'xy', 'open')
    expect(open).toEqual([
      [1, 1],
      [0, 0],
      [1, 0],
      [0, 1],
    ])
  })

  it('xz 平面取 x/z 坐标', () => {
    expect(
      fitPathPoints(
        [
          [0.2, 5, 0.3],
          [0.4, 6, 0.5],
        ],
        'xz',
        'open',
      ),
    ).toEqual([
      [0.2, 0.3],
      [0.4, 0.5],
    ])
  })

  it('合并近似重复点，少于两点返回空', () => {
    expect(
      fitPathPoints(
        [
          [0, 0, 0],
          [0.0001, 0.0001, 0],
        ],
        'xy',
        'open',
      ),
    ).toEqual([])
  })

  it('控制点不超过上限', () => {
    const positions: [number, number, number][] = Array.from({ length: 400 }, (_, index) => [
      Math.cos((index / 400) * Math.PI * 2),
      Math.sin((index / 400) * Math.PI * 2),
      0,
    ])
    const fit = fitPathPoints(positions, 'xy', 'closed')
    expect(fit.length).toBeLessThanOrEqual(MAX_FIT_POINTS)
    expect(fit.length).toBeGreaterThan(2)
  })
})
