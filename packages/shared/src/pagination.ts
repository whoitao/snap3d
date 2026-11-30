import { z } from 'zod'

/** 列表分页约定：page 从 1 开始，limit 默认 20、最大 100。 */
export const DEFAULT_PAGE = 1
export const DEFAULT_PAGE_LIMIT = 20
export const MAX_PAGE_LIMIT = 100

export const paginationSchema = z.strictObject({
  page: z.number().int().min(1),
  limit: z.number().int().min(1).max(MAX_PAGE_LIMIT),
  total: z.number().int().nonnegative(),
  totalPages: z.number().int().nonnegative(),
})

export type Pagination = z.infer<typeof paginationSchema>

export const paginationQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(DEFAULT_PAGE),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE_LIMIT).default(DEFAULT_PAGE_LIMIT),
})

export type PaginationQuery = z.infer<typeof paginationQuerySchema>

export interface PaginatedData<T> {
  items: T[]
  pagination: Pagination
}

export const paginatedDataSchema = <T extends z.ZodType>(itemSchema: T) =>
  z.strictObject({
    items: z.array(itemSchema),
    pagination: paginationSchema,
  })

export function buildPagination(
  page: number = DEFAULT_PAGE,
  limit: number = DEFAULT_PAGE_LIMIT,
  total = 0,
): Pagination {
  return {
    page,
    limit,
    total,
    totalPages: limit > 0 ? Math.ceil(total / limit) : 0,
  }
}
