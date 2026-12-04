import { z } from 'zod'

import { ERROR_CODES, SUCCESS_CODE, SUCCESS_MESSAGE, type ErrorCode } from './errors'
import { getErrorMessage } from './error-messages'
import { DEFAULT_LOCALE, type Locale } from './messages'
import { sceneBudgetFailureDetailSchema, type SceneBudgetFailureDetail } from './scene-budget'

/**
 * 统一响应体只允许 code / message / data / timestamp 四个顶层字段。
 */
export interface ApiSuccess<T> {
  code: typeof SUCCESS_CODE
  message: typeof SUCCESS_MESSAGE
  data: T
  timestamp: number
}

/** 字段级校验错误；键为字段机器名或 `locale.machineName`。 */
export interface ApiFailureData {
  fields: Record<string, string>
  /** 场景预算超限时的结构化明细（A5）。 */
  budget?: SceneBudgetFailureDetail
}

export interface ApiFailure {
  code: ErrorCode
  message: string
  data: ApiFailureData | null
  timestamp: number
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure

const errorCodeLiterals = Object.values(ERROR_CODES).map((code) => z.literal(code))

export const errorCodeSchema = z.union(
  errorCodeLiterals as unknown as [z.ZodLiteral<ErrorCode>, ...z.ZodLiteral<ErrorCode>[]],
)

export const successEnvelopeSchema = <T extends z.ZodType>(dataSchema: T) =>
  z.strictObject({
    code: z.literal(SUCCESS_CODE),
    message: z.literal(SUCCESS_MESSAGE),
    data: dataSchema,
    timestamp: z.number().int().nonnegative(),
  })

export const errorEnvelopeSchema = z.strictObject({
  code: errorCodeSchema,
  message: z.string().min(1),
  data: z.union([
    z.null(),
    z.strictObject({
      fields: z.record(z.string(), z.string()),
      budget: sceneBudgetFailureDetailSchema.optional(),
    }),
  ]),
  timestamp: z.number().int().nonnegative(),
})

export function successResponse<T>(data: T, timestamp: number = Date.now()): ApiSuccess<T> {
  return {
    code: SUCCESS_CODE,
    message: SUCCESS_MESSAGE,
    data,
    timestamp,
  }
}

export interface ErrorResponseOptions {
  message?: string
  /** 字段级错误放在 data.fields。 */
  fields?: Record<string, string>
  /** 场景预算超限明细放在 data.budget。 */
  budget?: SceneBudgetFailureDetail
  locale?: Locale
  timestamp?: number
}

export function errorResponse(
  code: ErrorCode,
  {
    message,
    fields,
    budget,
    locale = DEFAULT_LOCALE,
    timestamp = Date.now(),
  }: ErrorResponseOptions = {},
): ApiFailure {
  return {
    code,
    message: message ?? getErrorMessage(code, locale),
    data: fields || budget ? { fields: fields ?? {}, ...(budget ? { budget } : {}) } : null,
    timestamp,
  }
}
