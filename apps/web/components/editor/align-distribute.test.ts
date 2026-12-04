import { describe, expect, it } from 'vitest'

import { alignBoxes, distributeBoxes, type BoxEntry } from './align-distribute'

const box = (
  id: string,
  min: [number, number, number],
  max: [number, number, number],
): BoxEntry => ({ id, min, max })

describe('alignBoxes', () => {
  const entries = [box('a', [0, 0, 0], [2, 2, 2]), box('b', [5, 3, 1], [7, 5, 3])]

  it('left 把最小边对齐到整体最小边', () => {
    const deltas = alignBoxes(entries, 'x', 'min')
    expect(deltas.get('a')).toEqual([0, 0, 0])
    expect(deltas.get('b')).toEqual([-5, 0, 0])
  })

  it('right 把最大边对齐到整体最大边', () => {
    const deltas = alignBoxes(entries, 'x', 'max')
    expect(deltas.get('a')).toEqual([5, 0, 0])
    expect(deltas.get('b')).toEqual([0, 0, 0])
  })

  it('top 按 Y 轴最大边对齐，只改目标轴', () => {
    const deltas = alignBoxes(entries, 'y', 'max')
    expect(deltas.get('a')).toEqual([0, 3, 0])
    expect(deltas.get('b')).toEqual([0, 0, 0])
  })

  it('少于两项时返回空 Map', () => {
    expect(alignBoxes([entries[0]], 'x', 'min').size).toBe(0)
  })
})

describe('distributeBoxes', () => {
  it('首尾不动，中间按中心等距', () => {
    const entries = [
      box('a', [0, 0, 0], [2, 2, 2]), // center 1
      box('b', [4, 0, 0], [8, 2, 2]), // center 6
      box('c', [18, 0, 0], [22, 2, 2]), // center 20
    ]
    const deltas = distributeBoxes(entries, 'x')
    expect(deltas.get('a')).toEqual([0, 0, 0])
    expect(deltas.get('b')).toEqual([4.5, 0, 0])
    expect(deltas.get('c')).toEqual([0, 0, 0])
  })

  it('先按中心排序，输入顺序不影响结果', () => {
    const entries = [
      box('c', [18, 0, 0], [22, 2, 2]),
      box('a', [0, 0, 0], [2, 2, 2]),
      box('b', [4, 0, 0], [8, 2, 2]),
    ]
    expect(distributeBoxes(entries, 'x').get('b')).toEqual([4.5, 0, 0])
  })

  it('少于三项时没有可分布的内容', () => {
    const entries = [box('a', [0, 0, 0], [1, 1, 1]), box('b', [2, 0, 0], [3, 1, 1])]
    expect(distributeBoxes(entries, 'x').size).toBe(0)
  })
})
