import { describe, expect, it } from 'vitest'

import { ERROR_CODES } from './errors'
import { errorEnvelopeSchema, errorResponse, successResponse } from './response'
import type { SceneBudgetFailureDetail } from './scene-budget'

const BUDGET: SceneBudgetFailureDetail = {
  totals: {
    nodes: 3,
    meshes: 2,
    triangles: 1920,
    lights: 1,
    shadowLights: 0,
    bytes: 2048,
    textures: 0,
    models: { files: 0, bytes: 0, triangles: 0 },
  },
  violations: [
    {
      metric: 'triangles',
      value: 1920,
      limit: 1000,
      nodeIds: ['n_a0000000001', 'n_b0000000001'],
      advice: 'reduce_triangles',
      suggestion: '请删除或简化高面数对象后重试',
    },
  ],
  nodes: [
    {
      id: 'n_a0000000001',
      name: '球体',
      shape: 'sphere',
      triangles: 960,
      source: 'estimate',
    },
  ],
  missingMaterialNodeIds: [],
  missingTextures: [],
}

describe('errorResponse / errorEnvelopeSchema（A5 budget 扩展）', () => {
  it('带 budget 时写入 data.budget，并保留 fields', () => {
    const failure = errorResponse(ERROR_CODES.SCENE_BUDGET_EXCEEDED, {
      message: '场景超出预算',
      fields: { scene: '场景超出预算' },
      budget: BUDGET,
      timestamp: 1,
    })

    expect(failure.code).toBe(ERROR_CODES.SCENE_BUDGET_EXCEEDED)
    expect(failure.data).toMatchObject({
      fields: { scene: '场景超出预算' },
      budget: BUDGET,
    })
    expect(errorEnvelopeSchema.safeParse(failure).success).toBe(true)
  })

  it('只有 budget 时 data.fields 为空对象', () => {
    const failure = errorResponse(ERROR_CODES.SCENE_BUDGET_EXCEEDED, {
      budget: BUDGET,
      timestamp: 2,
    })
    expect(failure.data).toEqual({ fields: {}, budget: BUDGET })
  })

  it('没有 fields / budget 时保持 data 为 null', () => {
    const failure = errorResponse(ERROR_CODES.INTERNAL_ERROR, { timestamp: 3 })
    expect(failure.data).toBeNull()
    expect(errorEnvelopeSchema.safeParse(failure).success).toBe(true)
  })

  it('budget 结构不合法时无法通过统一响应校验', () => {
    const failure = errorResponse(ERROR_CODES.SCENE_BUDGET_EXCEEDED, {
      budget: {
        ...BUDGET,
        violations: [{ metric: 'triangles' }],
      } as unknown as SceneBudgetFailureDetail,
      timestamp: 4,
    })
    expect(errorEnvelopeSchema.safeParse(failure).success).toBe(false)
  })

  it('成功响应不受影响', () => {
    expect(successResponse({ ok: true }, 5)).toEqual({
      code: 0,
      message: 'success',
      data: { ok: true },
      timestamp: 5,
    })
  })
})
