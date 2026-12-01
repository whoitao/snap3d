import arEG from 'antd/locale/ar_EG'
import deDE from 'antd/locale/de_DE'
import enUS from 'antd/locale/en_US'
import esES from 'antd/locale/es_ES'
import frFR from 'antd/locale/fr_FR'
import hiIN from 'antd/locale/hi_IN'
import idID from 'antd/locale/id_ID'
import jaJP from 'antd/locale/ja_JP'
import koKR from 'antd/locale/ko_KR'
import ptBR from 'antd/locale/pt_BR'
import ruRU from 'antd/locale/ru_RU'
import viVN from 'antd/locale/vi_VN'
import zhCN from 'antd/locale/zh_CN'
import zhTW from 'antd/locale/zh_TW'

type AntdLocale = typeof zhCN

/** antd 内置组件的文案跟随后台界面语言；未知语言回退英文。 */
const ANTD_LOCALES: Record<string, AntdLocale> = {
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  'en-US': enUS,
  'ja-JP': jaJP,
  'ko-KR': koKR,
  'fr-FR': frFR,
  'de-DE': deDE,
  'es-ES': esES,
  'pt-BR': ptBR,
  'ru-RU': ruRU,
  'ar-SA': arEG,
  'hi-IN': hiIN,
  'id-ID': idID,
  'vi-VN': viVN,
}

export function antdLocaleFor(locale?: string | null): AntdLocale {
  const tag = locale?.trim()
  if (tag) {
    const exact = ANTD_LOCALES[tag]
    if (exact) return exact

    const base = tag.split('-')[0]?.toLowerCase()
    if (base === 'zh') return tag.toLowerCase().includes('tw') ? zhTW : zhCN
  }

  return enUS
}
