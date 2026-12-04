import { describe, expect, it } from 'vitest'

import { applyCoverCleanup, normalizeCoverPath, planCoverCleanup } from './covers-cleanup'

const NOW = new Date('2026-01-01T03:00:00.000Z')

const objects = [
  {
    path: 'covers/projects/p1/uploads/2026-01-01/referenced.webp',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: null,
    size: 100,
  },
  {
    path: 'covers/projects/p1/uploads/2026-01-01/orphan.webp',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: null,
    size: 100,
  },
  {
    path: 'covers/uploads/2026-01-01/recent.webp',
    createdAt: '2026-01-01T02:30:00.000Z',
    updatedAt: null,
    size: 100,
  },
  {
    path: 'covers/uploads/2026-01-01/unknown.webp',
    createdAt: null,
    updatedAt: null,
    size: 100,
  },
  {
    path: 'thumbnails/uploads/2026-01-01/not-cover.webp',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: null,
    size: 100,
  },
]

describe('封面孤儿清理规划', () => {
  it('只选 covers/ 下、超过安全窗口且未被引用的对象', () => {
    const plan = planCoverCleanup(
      objects,
      [
        'covers/projects/p1/uploads/2026-01-01/referenced.webp?v=2',
        'covers/projects/p1/uploads/2026-01-01/referenced.webp',
        null,
      ],
      { now: NOW, minAgeHours: 2 },
    )

    expect(plan.candidates.map((item) => item.path)).toEqual([
      'covers/projects/p1/uploads/2026-01-01/orphan.webp',
    ])
    expect(plan).toMatchObject({
      referenceCount: 1,
      skippedReferenced: 1,
      skippedRecent: 1,
      skippedUnknownAge: 1,
      skippedInvalid: 1,
    })
  })

  it('安全窗口内的封面即使未引用也不删除', () => {
    const plan = planCoverCleanup(objects, [], { now: NOW, minAgeHours: 4 })
    expect(plan.candidates).toHaveLength(0)
    expect(plan.skippedRecent).toBe(3)
  })

  it('只接受 covers/ 相对路径，拒绝绝对地址与路径穿越', () => {
    expect(normalizeCoverPath('covers/a/b.webp?v=1')).toBe('covers/a/b.webp')
    expect(normalizeCoverPath('https://example.com/cover.webp')).toBeNull()
    expect(normalizeCoverPath('covers/../secret.webp')).toBeNull()
    expect(normalizeCoverPath('thumbnails/a.webp')).toBeNull()
  })
})

describe('封面孤儿清理执行', () => {
  it('dry-run 只报告候选，不调用删除', async () => {
    const removed: string[] = []
    const plan = planCoverCleanup(objects, [], { now: NOW })

    const report = await applyCoverCleanup(plan, {
      dryRun: true,
      minAgeHours: 2,
      remove: async (path) => {
        removed.push(path)
      },
    })

    expect(removed).toEqual([])
    expect(report).toMatchObject({
      dryRun: true,
      scanned: objects.length,
      candidates: 2,
      deleted: 0,
      failed: 0,
    })
  })

  it('单条删除失败不中断整批，最后汇总删除数与失败数', async () => {
    const removed: string[] = []
    const plan = planCoverCleanup(
      [
        ...objects,
        {
          path: 'covers/projects/p1/uploads/2026-01-01/orphan-2.webp',
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: null,
          size: 100,
        },
      ],
      ['covers/projects/p1/uploads/2026-01-01/referenced.webp'],
      { now: NOW },
    )

    const report = await applyCoverCleanup(plan, {
      dryRun: false,
      minAgeHours: 2,
      remove: async (path) => {
        if (path.includes('orphan-2')) throw new Error('network down')
        removed.push(path)
      },
    })

    expect(removed).toEqual(['covers/projects/p1/uploads/2026-01-01/orphan.webp'])
    expect(report).toMatchObject({ candidates: 2, deleted: 1, failed: 1 })
    expect(report.failures[0]?.path).toContain('orphan-2.webp')
    expect(report.failures[0]?.message).toBe('network down')
  })
})
