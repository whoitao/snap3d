import { arSA } from './ar-SA'
import { deDE } from './de-DE'
import { enUS } from './en-US'
import { esES } from './es-ES'
import { frFR } from './fr-FR'
import { hiIN } from './hi-IN'
import { idID } from './id-ID'
import { jaJP } from './ja-JP'
import { koKR } from './ko-KR'
import { ptBR } from './pt-BR'
import { ruRU } from './ru-RU'
import { viVN } from './vi-VN'
import { zhTW } from './zh-TW'
import type { ContentTranslations } from './types'

/** 除默认语言 zh-CN 外的全部内容翻译；默认语言由主表回填。 */
export const CONTENT_TRANSLATIONS: Record<string, ContentTranslations> = {
  'zh-TW': zhTW,
  'en-US': enUS,
  'ja-JP': jaJP,
  'ko-KR': koKR,
  'fr-FR': frFR,
  'de-DE': deDE,
  'es-ES': esES,
  'pt-BR': ptBR,
  'ru-RU': ruRU,
  'ar-SA': arSA,
  'hi-IN': hiIN,
  'id-ID': idID,
  'vi-VN': viVN,
}

export type { ContentTranslationEntry, ContentTranslations } from './types'
