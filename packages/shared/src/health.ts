import { z } from 'zod'

import { successEnvelopeSchema } from './response'

/**
 * 健康检查负载：只暴露服务自身状态，不返回数据库连接或环境变量。
 */
export const healthDataSchema = z.strictObject({
  status: z.literal('ok'),
  service: z.string().min(1),
  version: z.string().min(1),
  uptimeSeconds: z.number().int().nonnegative(),
})

export type HealthData = z.infer<typeof healthDataSchema>

export const healthResponseSchema = successEnvelopeSchema(healthDataSchema)
