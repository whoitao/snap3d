import { describe, expect, it } from 'vitest'

import {
  rotationSnapRadians,
  sanitizeSnapStep,
  snapDegrees,
  snapToStep,
  snapVector,
} from './snapping'

describe('snapToStep', () => {
  it('吸附到最近的步长倍数', () => {
    expect(snapToStep(0.37, 0.1)).toBeCloseTo(0.4)
    expect(snapToStep(0.34, 0.1)).toBeCloseTo(0.3)
    expect(snapToStep(-0.26, 0.1)).toBeCloseTo(-0.3)
  })

  it('非法步长不改变原值', () => {
    expect(snapToStep(1.23, 0)).toBe(1.23)
    expect(snapToStep(1.23, Number.NaN)).toBe(1.23)
  })
})

describe('snapVector', () => {
  it('三个轴分别吸附', () => {
    expect(snapVector([0.12, -0.38, 1.01], 0.1)).toEqual([0.1, -0.4, 1])
  })
})

describe('snapDegrees', () => {
  it('按 15° 吸附并归一化到 0–360', () => {
    expect(snapDegrees(44, 15)).toBe(45)
    expect(snapDegrees(350, 15)).toBe(345)
    expect(snapDegrees(-10, 15)).toBe(345)
    expect(snapDegrees(360, 15)).toBe(0)
  })
})

describe('rotationSnapRadians', () => {
  it('默认 15° 转弧度', () => {
    expect(rotationSnapRadians(15)).toBeCloseTo(Math.PI / 12)
  })
})

describe('sanitizeSnapStep', () => {
  it('非法值回落到默认步长', () => {
    expect(sanitizeSnapStep(-1, 15)).toBe(15)
    expect(sanitizeSnapStep(0, 15)).toBe(15)
    expect(sanitizeSnapStep(30, 15)).toBe(30)
  })
})
