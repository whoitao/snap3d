import { describe, expect, it } from 'vitest'

import { parseNumberExpression } from './number-expression'

describe('parseNumberExpression', () => {
  it('解析四则运算与优先级', () => {
    expect(parseNumberExpression('2*0.3')).toBeCloseTo(0.6)
    expect(parseNumberExpression('1 + 2 * 3')).toBeCloseTo(7)
    expect(parseNumberExpression('(1 + 2) * 3')).toBeCloseTo(9)
    expect(parseNumberExpression('10 / 4')).toBeCloseTo(2.5)
  })

  it('支持正负号与空格', () => {
    expect(parseNumberExpression('-1.5')).toBeCloseTo(-1.5)
    expect(parseNumberExpression('  +2 ')).toBeCloseTo(2)
    expect(parseNumberExpression('3 - -2')).toBeCloseTo(5)
  })

  it('按单位后缀换算为显示单位', () => {
    expect(parseNumberExpression('20cm')).toBeCloseTo(0.2)
    expect(parseNumberExpression('5mm')).toBeCloseTo(0.005)
    expect(parseNumberExpression('1m + 20cm')).toBeCloseTo(1.2)
    expect(parseNumberExpression('20cm', { metersPerDisplayUnit: 0.01 })).toBeCloseTo(20)
    expect(parseNumberExpression('5mm', { metersPerDisplayUnit: 0.001 })).toBeCloseTo(5)
  })

  it('非法输入返回 null，不抛异常', () => {
    expect(parseNumberExpression('')).toBeNull()
    expect(parseNumberExpression('abc')).toBeNull()
    expect(parseNumberExpression('1 / 0')).toBeNull()
    expect(parseNumberExpression('(1 + 2')).toBeNull()
    expect(parseNumberExpression('1..2')).toBeNull()
    expect(parseNumberExpression('2 3')).toBeNull()
    expect(parseNumberExpression('20 km')).toBeNull()
  })
})
