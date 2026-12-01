import { z } from 'zod'

/**
 * 语言（locale）维度：后台语言管理的契约。
 * 语言是翻译表的外键目标，code 创建后不可修改。
 */
export const languageDirectionSchema = z.enum(['ltr', 'rtl'])

export type LanguageDirection = z.infer<typeof languageDirectionSchema>

export const languageCodeSchema = z
  .string()
  .trim()
  .min(2, '语言代码至少 2 个字符')
  .max(15, '语言代码最多 15 个字符')
  .regex(/^[a-z]{2}(-[A-Z]{2})?$/, '语言代码需形如 zh-CN')

export const languageViewSchema = z.strictObject({
  code: z.string(),
  nativeName: z.string(),
  direction: languageDirectionSchema,
  isEnabled: z.boolean(),
  isDefault: z.boolean(),
  sortOrder: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type LanguageView = z.infer<typeof languageViewSchema>

export const languageListDataSchema = z.strictObject({
  items: z.array(languageViewSchema),
})

export const createLanguageBodySchema = z.strictObject({
  code: languageCodeSchema,
  nativeName: z.string().trim().min(1, '名称不能为空').max(80),
  direction: languageDirectionSchema.default('ltr'),
  isEnabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(0),
})

export type CreateLanguageBody = z.infer<typeof createLanguageBodySchema>

/** code 是不可变主键，编辑只允许其余字段。 */
export const updateLanguageBodySchema = z.strictObject({
  nativeName: z.string().trim().min(1, '名称不能为空').max(80).optional(),
  direction: languageDirectionSchema.optional(),
  isEnabled: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(999).optional(),
})

export type UpdateLanguageBody = z.infer<typeof updateLanguageBodySchema>
