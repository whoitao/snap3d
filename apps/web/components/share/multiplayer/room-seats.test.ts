import { describe, expect, it } from 'vitest'

import { resolveWalkerSeat } from './room-seats'

describe('room seats', () => {
  it('keeps the first N walkers by id order', () => {
    const walkers = ['b', 'a', 'd', 'c']
    expect(resolveWalkerSeat('a', walkers, 2)).toBe(true)
    expect(resolveWalkerSeat('b', walkers, 2)).toBe(true)
    expect(resolveWalkerSeat('c', walkers, 2)).toBe(false)
    expect(resolveWalkerSeat('d', walkers, 2)).toBe(false)
  })

  it('always counts self even before presence includes it', () => {
    expect(resolveWalkerSeat('self', [], 20)).toBe(true)
    expect(resolveWalkerSeat('self', ['a'], 1)).toBe(false)
  })

  it('deduplicates ids and clamps the limit', () => {
    expect(resolveWalkerSeat('a', ['a', 'a', 'a'], 1)).toBe(true)
    expect(
      resolveWalkerSeat(
        'z',
        Array.from({ length: 25 }, (_, index) => `p${index}`),
        100,
      ),
    ).toBe(false)
    expect(resolveWalkerSeat('a', ['b'], Number.NaN)).toBe(true)
  })
})
