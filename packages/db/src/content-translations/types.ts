/** 内容翻译词表：key 与主表稳定标识一致（code 或 key）。 */
export interface ContentTranslationEntry {
  name: string
  description?: string | null
}

export interface ContentTranslations {
  projectTypes: Record<string, ContentTranslationEntry>
  materials: Record<string, ContentTranslationEntry>
  environments: Record<string, ContentTranslationEntry>
  lights: Record<string, ContentTranslationEntry>
  assets: Record<string, ContentTranslationEntry>
}
